import { createRoot } from "solid-js";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { DisconnectReason, VideoPresets } from "livekit-client";

import { reconnectDelay, shouldReconnect } from "./reconnect";
import { FakeRoom } from "./testing/fakeLivekit";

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

const { Voice } = await import("./state");

type VoiceState = InstanceType<typeof Voice>;

/**
 * Voice settings, `micOn: true, deafen: false` unless overridden
 */
const settingsWith = (
  overrides: { micOn?: boolean; deafen?: boolean } = {},
) => ({
  echoCancellation: true,
  autoGainControl: true,
  noiseSupression: "browser",
  micOn: true,
  deafen: false,
  ...overrides,
});

const createDevice = () => ({
  setWakeLocked: vi.fn(),
  releaseWakeLock: vi.fn(),
});

let device = createDevice();

/**
 * Voice state with the given settings and stubbed modals, sounds and device
 */
const createVoice = (settings = settingsWith()) =>
  createRoot(
    () =>
      new Voice(
        settings as never,
        { openModal: vi.fn() } as never,
        { playSound: vi.fn() } as never,
        device as never,
      ),
  );

/**
 * Channel whose first `joinCall()` settles when `finishJoin()` is called;
 * later calls settle at once. Each call hands out a new token.
 */
const channel = (id: string) => {
  let finishJoin = () => {};
  const credentials = (n: number) => ({
    url: `wss://${id}`,
    token: `${id}-${n}`,
  });
  const firstJoin = new Promise<{ url: string; token: string }>((resolve) => {
    finishJoin = () => resolve(credentials(1));
  });

  let joins = 0;
  return {
    id,
    havePermission: () => true,
    joinCall: vi.fn((_node: string) => {
      joins += 1;
      return joins === 1 ? firstJoin : Promise.resolve(credentials(joins));
    }),
    finishJoin: () => finishJoin(),
  };
};

type TestChannel = ReturnType<typeof channel>;

/**
 * Let pending promise callbacks run
 */
const flush = () => vi.advanceTimersByTimeAsync(0);

/**
 * Voice connected to channel "a", in a single room
 */
const connectedVoice = async (settings = settingsWith()) => {
  const voice = createVoice(settings);
  const a = channel("a");

  const joining = voice.connect(a as never);
  a.finishJoin();
  await flush();
  FakeRoom.instances[0].completeConnect();
  await joining;

  return voice;
};

/**
 * The room created last
 */
const latestRoom = () => FakeRoom.instances.at(-1)!;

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
    device = createDevice();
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

  test("a successful reconnect resets the count", async () => {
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
