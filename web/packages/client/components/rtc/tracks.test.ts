import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { DisconnectReason } from "livekit-client";

import { FakeRoom } from "./testing/fakeLivekit";
import { connectedVoice, flush, latestRoom } from "./testing/voiceHarness";

/**
 * Rooms whose tracks are being followed, i.e. `useTracks` subscriptions that
 * were created and not disposed
 */
const followed = vi.hoisted(() => new Set<unknown>());

vi.mock("livekit-client", async () => {
  const { livekitClientMock } = await import("./testing/fakeLivekit");
  return livekitClientMock;
});

vi.mock("solid-livekit-components", async () => {
  const { onCleanup } = await import("solid-js");
  return {
    RoomContext: {},
    // one "track" naming the room it belongs to, followed until the owner
    // it was created under is disposed
    useTracks: (_sources: unknown, options: { room: unknown }) => {
      followed.add(options.room);
      onCleanup(() => followed.delete(options.room));
      return () => [{ room: options.room }];
    },
  };
});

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
 * The current room drops and the first reconnect attempt builds a new one
 */
const rebuildRoom = async () => {
  latestRoom().emit("disconnected", DisconnectReason.SIGNAL_CLOSE);
  await vi.advanceTimersByTimeAsync(20_000);
};

describe("Voice: video tracks", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeRoom.instances = [];
    followed.clear();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response())),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  test("a view that stays mounted reads the rebuilt room's tracks", async () => {
    const voice = await connectedVoice();
    const first = latestRoom();
    // what a component that is not remounted keeps hold of
    const vidTracks = voice.vidTracks;
    expect(vidTracks()).toEqual([{ room: first }]);

    await rebuildRoom();
    latestRoom().completeConnect();
    await flush();

    expect(FakeRoom.instances).toHaveLength(2);
    expect(voice.vidTracks).toBe(vidTracks);
    expect(vidTracks()).toEqual([{ room: latestRoom() }]);
  });

  test("only the current room's tracks are followed", async () => {
    await connectedVoice();
    expect([...followed]).toEqual([FakeRoom.instances[0]]);

    await rebuildRoom();
    expect([...followed]).toEqual([FakeRoom.instances[1]]);

    latestRoom().failConnect(new Error("down"));
    await vi.advanceTimersByTimeAsync(20_000);
    expect([...followed]).toEqual([FakeRoom.instances[2]]);
  });

  test("leaving stops following and empties the list", async () => {
    const voice = await connectedVoice();
    const vidTracks = voice.vidTracks;

    voice.disconnect();

    expect(followed.size).toBe(0);
    expect(vidTracks()).toEqual([]);
  });

  test("leaving while reconnecting stops following", async () => {
    const voice = await connectedVoice();
    await rebuildRoom();

    voice.disconnect();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(followed.size).toBe(0);
    expect(voice.vidTracks()).toEqual([]);
  });
});
