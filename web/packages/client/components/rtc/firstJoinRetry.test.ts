import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { DisconnectReason } from "livekit-client";

import { FakeRoom } from "./testing/fakeLivekit";
import {
  channel,
  createVoice,
  device,
  flush,
  latestRoom,
  resetDevice,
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
 * Start joining channel "a" up to the point where its first room is
 * connecting
 */
const joiningVoice = async () => {
  const voice = createVoice();
  const a = channel("a");
  const joining = voice.connect(a as never);
  // the tests look at the outcome through the state
  const outcome = joining.then(
    () => "joined",
    (error: unknown) => error,
  );
  a.finishJoin();
  await flush();
  return { voice, a, outcome };
};

describe("Voice: a first join that fails before connecting", () => {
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

  test("is tried once more with a new room and a new token", async () => {
    const { voice, a, outcome } = await joiningVoice();
    const first = latestRoom();
    expect(voice.state()).toBe("CONNECTING");

    first.failConnect(new Error("closed"));
    await flush();

    expect(FakeRoom.instances).toHaveLength(2);
    expect(voice.room()).toBe(latestRoom());
    expect(voice.state()).toBe("CONNECTING");
    expect(a.joinCall).toHaveBeenCalledTimes(2);
    expect(latestRoom().connect).toHaveBeenCalledWith(
      "wss://a",
      "a-2",
      expect.anything(),
    );
    expect(first.disconnect).toHaveBeenCalled();

    latestRoom().completeConnect();
    await flush();

    expect(await outcome).toBe("joined");
    expect(voice.state()).toBe("CONNECTED");
    expect(voice.channel()?.id).toBe("a");
    // one join sound, as for a join that worked at once
    expect(
      sound.playSound.mock.calls.filter(([name]) => name === "userJoinVoice"),
    ).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  test("is not tried a third time", async () => {
    const { voice, a, outcome } = await joiningVoice();
    const down = new Error("closed");

    latestRoom().failConnect(down);
    await flush();
    latestRoom().failConnect(down);
    await flush();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(await outcome).toBe(down);
    expect(FakeRoom.instances).toHaveLength(2);
    expect(a.joinCall).toHaveBeenCalledTimes(2);
    expect(voice.state()).toBe("DISCONNECTED");
    expect(voice.channel()?.id).toBe("a");
    expect(device.releaseWakeLock).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  test("is not tried again after the user left", async () => {
    const { voice, a, outcome } = await joiningVoice();
    const first = latestRoom();

    voice.disconnect();
    first.failConnect(new Error("closed"));
    await flush();

    await outcome;
    expect(FakeRoom.instances).toHaveLength(1);
    expect(a.joinCall).toHaveBeenCalledTimes(1);
    expect(voice.state()).toBe("READY");
    expect(voice.channel()).toBeUndefined();
  });

  test("is not tried again in a channel the user moved on from", async () => {
    const { voice, a } = await joiningVoice();
    const first = latestRoom();

    const b = channel("b");
    void voice.connect(b as never).catch(() => {});
    b.finishJoin();
    await flush();
    first.failConnect(new Error("closed"));
    await flush();

    expect(FakeRoom.instances).toHaveLength(2);
    expect(a.joinCall).toHaveBeenCalledTimes(1);
    expect(voice.channel()?.id).toBe("b");
    expect(voice.state()).toBe("CONNECTING");
  });

  test("is not tried again when the server refused it", async () => {
    const { voice, a, outcome } = await joiningVoice();
    const refused = new Error("refused");
    const first = latestRoom();

    // livekit reports the reason, then rejects
    first.emit("disconnected", DisconnectReason.USER_REJECTED);
    first.failConnect(refused);
    await flush();

    expect(await outcome).toBe(refused);
    expect(FakeRoom.instances).toHaveLength(1);
    expect(a.joinCall).toHaveBeenCalledTimes(1);
    expect(voice.state()).toBe("DISCONNECTED");
  });

  test("a failed token request is not repeated", async () => {
    const voice = createVoice();
    const a = channel("a");
    const offline = new Error("offline");
    a.joinCall.mockRejectedValue(offline);

    const outcome = voice.connect(a as never).then(
      () => "joined",
      (error: unknown) => error,
    );
    await flush();

    expect(await outcome).toBe(offline);
    expect(a.joinCall).toHaveBeenCalledTimes(1);
    expect(FakeRoom.instances).toHaveLength(1);
  });

  test("a call that connected and then dropped still reconnects as before", async () => {
    const { voice, a } = await joiningVoice();
    latestRoom().completeConnect();
    await flush();

    latestRoom().emit("disconnected", DisconnectReason.SIGNAL_CLOSE);
    expect(voice.state()).toBe("RECONNECTING");
    await vi.advanceTimersByTimeAsync(1000);
    expect(FakeRoom.instances).toHaveLength(2);
    expect(a.joinCall).toHaveBeenCalledTimes(2);
  });
});
