import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { DisconnectReason, VideoPresets } from "livekit-client";

import { reconnectDelay, shouldReconnect, withTimeout } from "./reconnect";
import { FakeRoom } from "./testing/fakeLivekit";
import {
  type TestChannel,
  type VoiceState,
  channel,
  connectedVoice,
  device,
  flush,
  latestRoom,
  resetDevice,
  settingsWith,
  sound,
} from "./testing/voiceHarness";

vi.mock("livekit-client", async () => {
  const { livekitClientMock } = await import("./testing/fakeLivekit");
  return livekitClientMock;
});

vi.mock("solid-livekit-components", () => ({
  RoomContext: {},
  useTracks: () => () => [],
}));

vi.mock("@revolt/client", () => ({ useSound: vi.fn() }));
vi.mock("@revolt/common", () => ({ useDevice: vi.fn() }));
vi.mock("@revolt/modal", () => ({ useModals: vi.fn() }));
vi.mock("@revolt/state", () => ({ useState: vi.fn() }));
vi.mock("@revolt/instance", () => ({
  useInstance: () => ({
    config: {
      features: {
        livekit: { nodes: [{ name: "node", public_url: "wss://node" }] },
      },
    },
    limits: () => ({}),
  }),
}));
vi.mock("@revolt/ui/components/features/voice/callCard/VoiceCallCard", () => ({
  VoiceCallCardContext: () => null,
}));
vi.mock("./components/InRoom", () => ({ InRoom: () => null }));
vi.mock("./components/RoomAudioManager", () => ({
  RoomAudioManager: () => null,
}));
vi.mock("./VoiceProcessor", () => ({ VoiceProcessor: class {} }));

/**
 * The current room's connection drops for a reason worth reconnecting
 */
const drop = () =>
  latestRoom().emit("disconnected", DisconnectReason.SIGNAL_CLOSE);

/**
 * Wait out any backoff delay, so the next attempt is under way
 */
const nextAttempt = () => vi.advanceTimersByTimeAsync(20_000);

/**
 * Rooms still connected to the server that the client no longer tracks,
 * so nothing will ever disconnect them
 */
const zombies = (voice: VoiceState) =>
  FakeRoom.instances.filter(
    (room) => room.connected && room !== (voice.room() as unknown),
  );

describe("Voice: reconnecting", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeRoom.instances = [];
    resetDevice();
    sound.playSound.mockClear();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response())),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  test("stops after 5 failed attempts even though every attempt rebuilds the room", async () => {
    const voice = await connectedVoice(); // one FakeRoom, CONNECTED
    FakeRoom.instances[0].emit("disconnected", DisconnectReason.SIGNAL_CLOSE);
    for (let i = 0; i < 10; i++) {
      await vi.advanceTimersByTimeAsync(20_000);
      FakeRoom.instances.at(-1)!.failConnect(new Error("down"));
    }
    expect(FakeRoom.instances).toHaveLength(1 + 5);
    expect(voice.state()).toBe("DISCONNECTED");
    expect(vi.getTimerCount()).toBe(0);
  });

  test("reconnectDelay doubles from 1 s and caps at 16 s", () => {
    const delays = [1, 2, 3, 4, 5, 6].map((n) => reconnectDelay(n));
    expect(delays).toEqual([1000, 2000, 4000, 8000, 16000, 16000]);
  });

  test("intentional disconnects do not reconnect", () => {
    const intentional = [
      DisconnectReason.CLIENT_INITIATED,
      DisconnectReason.DUPLICATE_IDENTITY,
      DisconnectReason.PARTICIPANT_REMOVED,
      DisconnectReason.ROOM_DELETED,
      DisconnectReason.USER_REJECTED,
    ];
    for (const reason of intentional) {
      expect(shouldReconnect(reason)).toBe(false);
    }
    expect(shouldReconnect(DisconnectReason.SIGNAL_CLOSE)).toBe(true);
    expect(shouldReconnect(DisconnectReason.JOIN_FAILURE)).toBe(true);
    expect(shouldReconnect(undefined)).toBe(true);
  });

  test("backoff delays really apply between attempts", async () => {
    await connectedVoice();
    drop();

    await vi.advanceTimersByTimeAsync(999);
    expect(FakeRoom.instances).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeRoom.instances).toHaveLength(2);

    latestRoom().failConnect(new Error("down"));
    await vi.advanceTimersByTimeAsync(1999);
    expect(FakeRoom.instances).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeRoom.instances).toHaveLength(3);
  });

  test("each attempt fetches a fresh token", async () => {
    const voice = await connectedVoice();
    const a = voice.channel() as unknown as TestChannel;
    drop();

    for (let n = 2; n <= 4; n++) {
      await nextAttempt();
      expect(a.joinCall).toHaveBeenCalledTimes(n);
      expect(latestRoom().connect).toHaveBeenCalledWith(
        "wss://a",
        `a-${n}`,
        expect.anything(),
      );
      latestRoom().failConnect(new Error("down"));
    }
  });

  test("a reconnect that stays up for 30 s resets the count", async () => {
    const voice = await connectedVoice();
    drop();
    for (let i = 0; i < 4; i++) {
      await nextAttempt();
      latestRoom().failConnect(new Error("down"));
    }
    await nextAttempt();
    latestRoom().completeConnect();
    await flush();
    expect(voice.state()).toBe("CONNECTED");
    expect(FakeRoom.instances).toHaveLength(1 + 5);

    await vi.advanceTimersByTimeAsync(30_000);
    expect(vi.getTimerCount()).toBe(0);
    drop();
    for (let i = 0; i < 5; i++) {
      await nextAttempt();
      expect(voice.state()).toBe("RECONNECTING");
      latestRoom().failConnect(new Error("down"));
    }
    await flush();
    expect(FakeRoom.instances).toHaveLength(1 + 5 + 5);
    expect(voice.state()).toBe("DISCONNECTED");
  });

  test("a call that connects and drops again each time stops after 5 attempts", async () => {
    const voice = await connectedVoice();
    const a = voice.channel() as unknown as TestChannel;
    drop();

    for (let i = 0; i < 10; i++) {
      await nextAttempt();
      latestRoom().completeConnect();
      await flush();
      drop();
    }

    expect(a.joinCall).toHaveBeenCalledTimes(1 + 5);
    expect(FakeRoom.instances).toHaveLength(1 + 5);
    expect(voice.state()).toBe("DISCONNECTED");
    expect(vi.getTimerCount()).toBe(0);
  });

  test("the backoff keeps growing while reconnects do not last", async () => {
    await connectedVoice();
    drop();
    await nextAttempt();
    latestRoom().completeConnect();
    await flush();
    await vi.advanceTimersByTimeAsync(29_999);
    drop(); // second attempt: 2 s, not 1 s

    await vi.advanceTimersByTimeAsync(1999);
    expect(FakeRoom.instances).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeRoom.instances).toHaveLength(3);
  });

  test("reconnecting does not replay the join sound", async () => {
    await connectedVoice();
    const joinSounds = () =>
      sound.playSound.mock.calls.filter(([name]) => name === "userJoinVoice");
    expect(joinSounds()).toHaveLength(1);

    drop();
    await nextAttempt();
    latestRoom().completeConnect();
    await flush();

    expect(FakeRoom.instances).toHaveLength(2);
    expect(joinSounds()).toHaveLength(1);
  });

  test("state is RECONNECTING during backoff and attempts, CONNECTED after", async () => {
    const voice = await connectedVoice();
    const a = voice.channel();

    drop();
    expect(voice.state()).toBe("RECONNECTING");
    expect(voice.channel()).toBe(a);

    await nextAttempt();
    expect(FakeRoom.instances).toHaveLength(2);
    expect(voice.state()).toBe("RECONNECTING");
    expect(voice.channel()).toBe(a);

    latestRoom().failConnect(new Error("down"));
    await flush();
    expect(voice.state()).toBe("RECONNECTING");
    expect(voice.channel()).toBe(a);

    await nextAttempt();
    latestRoom().completeConnect();
    await flush();
    expect(voice.state()).toBe("CONNECTED");
    expect(voice.channel()).toBe(a);
    expect(voice.room()).toBe(latestRoom());
    expect(zombies(voice)).toEqual([]);
  });

  test("SDK reconnecting/reconnected events surface RECONNECTING then CONNECTED", async () => {
    const voice = await connectedVoice();
    const room = latestRoom();

    room.emit("reconnecting");
    expect(voice.state()).toBe("RECONNECTING");
    room.emit("reconnected");
    expect(voice.state()).toBe("CONNECTED");

    room.emit("signalReconnecting");
    expect(voice.state()).toBe("RECONNECTING");
    room.emit("reconnected");
    expect(voice.state()).toBe("CONNECTED");

    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeRoom.instances).toEqual([room]);
    expect(voice.room()).toBe(room);
  });

  test("a muted user is still muted after reconnecting", async () => {
    const settings = settingsWith({ micOn: false });
    await connectedVoice(settings);
    drop();
    await nextAttempt();
    latestRoom().completeConnect();
    await flush();

    const mic = latestRoom().localParticipant.setMicrophoneEnabled;
    expect(FakeRoom.instances).toHaveLength(2);
    expect(mic).toHaveBeenCalledWith(false);
    expect(mic).not.toHaveBeenCalledWith(true);
    expect(settings.micOn).toBe(false);
  });

  test("a deafened user stays silent after reconnecting", async () => {
    const settings = settingsWith({ micOn: true, deafen: true });
    await connectedVoice(settings);
    drop();
    await nextAttempt();
    latestRoom().completeConnect();
    await flush();

    const mic = latestRoom().localParticipant.setMicrophoneEnabled;
    expect(FakeRoom.instances).toHaveLength(2);
    expect(mic).toHaveBeenCalledWith(false);
    expect(mic).not.toHaveBeenCalledWith(true);
    expect(settings.micOn).toBe(true);
    expect(settings.deafen).toBe(true);
  });

  test("mute during backoff stays muted after reconnect", async () => {
    const settings = settingsWith({ micOn: true });
    const voice = await connectedVoice(settings);
    const dropped = latestRoom();
    drop();

    await voice.toggleMute();
    expect(settings.micOn).toBe(false);
    expect(voice.microphone()).toBe(false);
    // nothing is published on the dead room
    expect(dropped.localParticipant.setMicrophoneEnabled).toHaveBeenCalledTimes(
      1,
    );

    await nextAttempt();
    latestRoom().completeConnect();
    await flush();

    const mic = latestRoom().localParticipant.setMicrophoneEnabled;
    expect(FakeRoom.instances).toHaveLength(2);
    expect(mic).toHaveBeenCalledWith(false);
    expect(mic).not.toHaveBeenCalledWith(true);
    expect(settings.micOn).toBe(false);
  });

  test("deafen during backoff stays deafened after reconnect", async () => {
    const settings = settingsWith({ micOn: true, deafen: false });
    const voice = await connectedVoice(settings);
    const dropped = latestRoom();
    drop();

    await voice.toggleDeafen();
    expect(settings.deafen).toBe(true);
    expect(voice.deafen()).toBe(true);
    expect(dropped.localParticipant.setMicrophoneEnabled).toHaveBeenCalledTimes(
      1,
    );

    await nextAttempt();
    latestRoom().completeConnect();
    await flush();

    const mic = latestRoom().localParticipant.setMicrophoneEnabled;
    expect(mic).toHaveBeenCalledWith(false);
    expect(mic).not.toHaveBeenCalledWith(true);
    expect(settings.micOn).toBe(true);
    expect(settings.deafen).toBe(true);
  });

  test("unmute while an attempt is connecting is published once it connects", async () => {
    const settings = settingsWith({ micOn: false });
    const voice = await connectedVoice(settings);
    drop();
    await nextAttempt();

    await voice.toggleMute();
    expect(settings.micOn).toBe(true);
    const mic = latestRoom().localParticipant.setMicrophoneEnabled;
    expect(mic).not.toHaveBeenCalled();

    latestRoom().completeConnect();
    await flush();
    expect(mic).toHaveBeenCalledTimes(1);
    expect(mic).toHaveBeenCalledWith(true);
  });

  test("mute while deafened during backoff undeafens with the microphone on", async () => {
    const settings = settingsWith({ micOn: false, deafen: true });
    const voice = await connectedVoice(settings);
    drop();

    await voice.toggleMute();
    expect(settings.deafen).toBe(false);
    expect(settings.micOn).toBe(true);
  });

  test("mute during an SDK reconnect is applied when it resumes", async () => {
    const settings = settingsWith({ micOn: true });
    const voice = await connectedVoice(settings);
    const room = latestRoom();
    const mic = room.localParticipant.setMicrophoneEnabled;

    room.emit("reconnecting");
    await voice.toggleMute();
    expect(settings.micOn).toBe(false);
    expect(mic).toHaveBeenCalledTimes(1);

    room.emit("reconnected");
    await flush();
    expect(mic).toHaveBeenCalledTimes(2);
    expect(mic).toHaveBeenLastCalledWith(false);
    expect(FakeRoom.instances).toEqual([room]);
  });

  test("an SDK reconnect without a toggle publishes nothing new", async () => {
    await connectedVoice();
    const room = latestRoom();

    room.emit("reconnecting");
    room.emit("reconnected");
    await flush();

    expect(room.localParticipant.setMicrophoneEnabled).toHaveBeenCalledTimes(1);
  });

  test("leaving during backoff cancels the pending attempt", async () => {
    const voice = await connectedVoice();
    device.releaseWakeLock.mockClear();
    drop();

    voice.disconnect();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(FakeRoom.instances).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(device.releaseWakeLock).toHaveBeenCalled();
    expect(voice.state()).toBe("READY");
    expect(zombies(voice)).toEqual([]);
  });

  test("leaving while an attempt is connecting leaves nothing connected", async () => {
    const voice = await connectedVoice();
    drop();
    await nextAttempt();
    const attempt = latestRoom();

    voice.disconnect();
    attempt.completeConnect(); // the server accepts the join anyway
    await vi.advanceTimersByTimeAsync(60_000);

    expect(FakeRoom.instances).toHaveLength(2);
    expect(voice.state()).toBe("READY");
    expect(attempt.connected).toBe(false);
    expect(zombies(voice)).toEqual([]);
  });

  test("switching channel during backoff connects only the new channel", async () => {
    const voice = await connectedVoice();
    drop();

    const b = channel("b");
    const joining = voice.connect(b as never);
    b.finishJoin();
    await flush();
    latestRoom().completeConnect();
    await joining;
    await vi.advanceTimersByTimeAsync(60_000);

    expect(zombies(voice)).toEqual([]);
    expect(voice.channel()?.id).toBe("b");
    expect(voice.state()).toBe("CONNECTED");
    expect(FakeRoom.instances).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  test("the wake lock is held while reconnecting and released when giving up", async () => {
    const voice = await connectedVoice();
    device.releaseWakeLock.mockClear();
    drop();

    for (let attempt = 1; attempt <= 5; attempt++) {
      await nextAttempt();
      expect(device.releaseWakeLock).not.toHaveBeenCalled();
      latestRoom().failConnect(new Error("down"));
    }
    await flush();

    expect(device.releaseWakeLock).toHaveBeenCalledTimes(1);
    expect(voice.state()).toBe("DISCONNECTED");
    expect(voice.channel()?.id).toBe("a");
  });

  test("a failed token request counts as a failed attempt", async () => {
    const voice = await connectedVoice();
    const a = voice.channel() as unknown as TestChannel;
    a.joinCall.mockRejectedValue(new Error("offline"));
    drop();

    for (let i = 0; i < 10; i++) await nextAttempt();

    expect(a.joinCall).toHaveBeenCalledTimes(1 + 5);
    expect(FakeRoom.instances).toHaveLength(1 + 5);
    expect(voice.state()).toBe("DISCONNECTED");
    expect(vi.getTimerCount()).toBe(0);
  });

  test("a token request that never answers counts as a failed attempt", async () => {
    const voice = await connectedVoice();
    const a = voice.channel() as unknown as TestChannel;
    a.joinCall.mockReturnValue(new Promise(() => {}));
    drop();

    await vi.advanceTimersByTimeAsync(1000 + 9999);
    expect(a.joinCall).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1 + 2000);
    expect(a.joinCall).toHaveBeenCalledTimes(3);

    await vi.advanceTimersByTimeAsync(120_000);
    expect(a.joinCall).toHaveBeenCalledTimes(1 + 5);
    expect(voice.state()).toBe("DISCONNECTED");
    expect(vi.getTimerCount()).toBe(0);
  });

  test("a latency probe that never answers counts as a failed attempt", async () => {
    const voice = await connectedVoice();
    const a = voice.channel() as unknown as TestChannel;
    const probe = vi.fn(
      (_url: string, _init?: RequestInit) => new Promise<Response>(() => {}),
    );
    vi.stubGlobal("fetch", probe);
    drop();

    await vi.advanceTimersByTimeAsync(1000);
    expect(probe).toHaveBeenCalledTimes(1);
    const signal = probe.mock.calls[0][1]?.signal;
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(signal?.aborted).toBe(true);

    await vi.advanceTimersByTimeAsync(120_000);
    expect(probe).toHaveBeenCalledTimes(5);
    expect(a.joinCall).toHaveBeenCalledTimes(1);
    expect(voice.state()).toBe("DISCONNECTED");
    expect(vi.getTimerCount()).toBe(0);
  });

  test("leaving while a request is unanswered stops the attempts", async () => {
    const voice = await connectedVoice();
    const a = voice.channel() as unknown as TestChannel;
    a.joinCall.mockReturnValue(new Promise(() => {}));
    drop();
    await vi.advanceTimersByTimeAsync(1000);

    voice.disconnect();
    await vi.advanceTimersByTimeAsync(120_000);

    expect(a.joinCall).toHaveBeenCalledTimes(2);
    expect(FakeRoom.instances).toHaveLength(2);
    expect(voice.state()).toBe("READY");
    expect(vi.getTimerCount()).toBe(0);
  });

  test("withTimeout passes a result through and leaves no timer", async () => {
    await expect(withTimeout(async () => "ok", 10_000)).resolves.toBe("ok");
    expect(vi.getTimerCount()).toBe(0);

    const failing = withTimeout(() => Promise.reject(new Error("no")), 10_000);
    await expect(failing).rejects.toThrow("no");
    expect(vi.getTimerCount()).toBe(0);
  });

  test("withTimeout without a limit waits for as long as it takes", async () => {
    let settled = false;
    void withTimeout(() => new Promise(() => {})).finally(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(600_000);
    expect(settled).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  test("an intentional disconnect (DUPLICATE_IDENTITY) does not retry", async () => {
    const voice = await connectedVoice();
    latestRoom().emit("disconnected", DisconnectReason.DUPLICATE_IDENTITY);
    await vi.advanceTimersByTimeAsync(60_000);

    expect(FakeRoom.instances).toHaveLength(1);
    expect(voice.state()).toBe("DISCONNECTED");
    expect(vi.getTimerCount()).toBe(0);
  });

  test("Room is created with adaptiveStream and dynacast and upstream's 720p defaults", async () => {
    await connectedVoice();
    const o = FakeRoom.instances[0].options;
    expect(o?.adaptiveStream).toBe(true);
    expect(o?.dynacast).toBe(true);
    expect(o?.publishDefaults?.audioPreset).toBeUndefined(); // no musicHighQuality
    expect(o?.publishDefaults?.videoEncoding).toBe(VideoPresets.h720.encoding);
  });
});
