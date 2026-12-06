import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { FakeRoom, fakeScreenSharePublication } from "./testing/fakeLivekit";
import {
  connectedVoice,
  flush,
  latestRoom,
  settingsWith,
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
    limits: () => ({ video_resolution: [0, 0] }),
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
 * Settings of a user who ticked "Don't ask me again" after choosing 1440p at
 * 60 fps
 */
const dontAsk = (screenShareAudio: boolean) =>
  settingsWith({
    screenShareQualityAsk: false,
    screenShareQuality: "qhd",
    screenShareFrameRate: 60,
    screenShareAudio,
  });

describe("Voice: starting a screen share", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeRoom.instances = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response())),
    );
    // no desktop picker, not fullscreen
    vi.stubGlobal("window", {});
    vi.stubGlobal("document", {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  test('with "don\'t ask again" a new share applies the saved quality', async () => {
    const voice = await connectedVoice(dontAsk(true));
    const pub = fakeScreenSharePublication();
    const participant = latestRoom().localParticipant;
    participant.setScreenShareEnabled.mockResolvedValueOnce(pub);

    await voice.toggleScreenshare();
    await flush();

    const apply = pub.videoTrack.applyScreenShareConstraints;
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith(
      {
        resolution: { width: 2560, height: 1440, frameRate: 60 },
        contentHint: "motion",
      },
      { maxBitrate: 12_000_000, maxFramerate: 60 },
    );
  });

  test('with "don\'t ask again" the sender gets the saved encoding', async () => {
    const voice = await connectedVoice(dontAsk(true));
    const pub = fakeScreenSharePublication();
    const participant = latestRoom().localParticipant;
    participant.setScreenShareEnabled.mockResolvedValueOnce(pub);

    await voice.toggleScreenshare();
    await flush();

    expect(pub.videoTrack.sender!.encodings()[1]).toMatchObject({
      maxBitrate: 12_000_000,
      maxFramerate: 60,
    });
  });

  test('with "don\'t ask again" a new share applies the saved audio choice', async () => {
    const voice = await connectedVoice(dontAsk(false));
    const pub = fakeScreenSharePublication();
    const audio = { track: { kind: "audio" } };
    const participant = latestRoom().localParticipant;
    participant.setScreenShareEnabled.mockResolvedValueOnce(pub);
    participant.getTrackPublication.mockReturnValue(audio);

    await voice.toggleScreenshare();
    await flush();

    expect(participant.unpublishTrack).toHaveBeenCalledWith(audio.track);
  });
});
