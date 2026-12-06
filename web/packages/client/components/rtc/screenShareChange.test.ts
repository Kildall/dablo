import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  type FakeScreenShareSender,
  FakeRoom,
  fakeScreenSharePublication,
} from "./testing/fakeLivekit";
import {
  connectedVoice,
  flush,
  latestRoom,
  settingsWith,
} from "./testing/voiceHarness";

/**
 * The server's video resolution limit the instance reports, 0 meaning
 * unlimited
 */
const instance = vi.hoisted(() => ({
  limit: [0, 0] as [number, number],
}));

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
    limits: () => ({ video_resolution: instance.limit }),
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
 * Voice sharing its screen at 720p 30 fps ("don't ask again") under the given
 * server limit, with the publication the share resolved to; its video track
 * has the given sender (a fake one by default, none for `null`)
 */
const sharingVoice = async ({
  limit,
  sender,
}: {
  limit: [number, number];
  sender?: FakeScreenShareSender | null;
}) => {
  instance.limit = limit;
  const settings = settingsWith({
    screenShareQualityAsk: false,
    screenShareQuality: "low",
    screenShareFrameRate: 30,
  });
  const voice = await connectedVoice(settings);

  const room = latestRoom();
  const participant = room.localParticipant;
  const pub = fakeScreenSharePublication(sender);
  participant.setScreenShareEnabled.mockImplementationOnce(async (enabled) => {
    participant.isScreenShareEnabled = enabled;
    return pub;
  });
  participant.getTrackPublication.mockImplementation((source) =>
    source === "screen_share" ? pub : undefined,
  );

  await voice.toggleScreenshare();
  await flush();

  return { voice, room, pub, settings };
};

describe("Voice: changing the quality of a screen share", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeRoom.instances = [];
    instance.limit = [0, 0];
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

  test("applies the new tier to the live track without restarting the share", async () => {
    const { voice, room, pub } = await sharingVoice({ limit: [0, 0] });
    const participant = room.localParticipant;
    const apply = pub.videoTrack.applyScreenShareConstraints;

    expect(await voice.changeScreenShareQuality("uhd", 60)).toBe(true);
    expect(apply).toHaveBeenLastCalledWith(
      {
        resolution: { width: 3840, height: 2160, frameRate: 60 },
        contentHint: "motion",
      },
      { maxBitrate: 20_000_000, maxFramerate: 60 },
    );
    // only the original start
    expect(participant.setScreenShareEnabled).toHaveBeenCalledTimes(1);
    expect(participant.unpublishTrack).not.toHaveBeenCalled();
    expect(voice.activeScreenShareQuality()).toBe("uhd");
  });

  test("refuses a tier above the server limit", async () => {
    const { voice, pub, settings } = await sharingVoice({
      limit: [1920, 1080],
    });
    const apply = pub.videoTrack.applyScreenShareConstraints;
    // the original start
    expect(apply).toHaveBeenCalledTimes(1);

    expect(await voice.changeScreenShareQuality("uhd", 60)).toBe(false);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(settings.screenShareFrameRate).toBe(30);
    expect(voice.activeScreenShareQuality()).toBe("low");
  });

  test("a frame-rate-only change reaches the screen-share sender", async () => {
    const { voice, pub } = await sharingVoice({ limit: [0, 0] });
    const track = pub.videoTrack;
    // what livekit recorded after encoding the start
    track.lastEncodedDimensions = { width: 1280, height: 720 };
    let recomputes: { width: number; height: number } | undefined;
    track.applyScreenShareConstraints.mockImplementationOnce(async () => {
      recomputes = track.lastEncodedDimensions;
      return undefined;
    });

    expect(await voice.changeScreenShareQuality("low", 60)).toBe(true);
    // livekit is made to recompute the encodings although the size is the same
    expect(recomputes).toBeUndefined();
    expect(track.sender!.encodings()).toEqual([
      {
        rid: "q",
        active: true,
        scaleResolutionDownBy: 2,
        maxBitrate: 500_000,
        maxFramerate: 30,
      },
      {
        rid: "h",
        active: true,
        scaleResolutionDownBy: 1,
        maxBitrate: 3_000_000,
        maxFramerate: 60,
      },
    ]);
  });

  test("a tier change reaches the screen-share sender", async () => {
    const { voice, pub } = await sharingVoice({ limit: [0, 0] });

    expect(await voice.changeScreenShareQuality("uhd", 60)).toBe(true);
    expect(pub.videoTrack.sender!.encodings()[1]).toMatchObject({
      maxBitrate: 20_000_000,
      maxFramerate: 60,
    });
  });

  test("changes the quality of a share that has no sender yet", async () => {
    const { voice, pub } = await sharingVoice({ limit: [0, 0], sender: null });
    const apply = pub.videoTrack.applyScreenShareConstraints;

    expect(await voice.changeScreenShareQuality("uhd", 60)).toBe(true);
    expect(apply).toHaveBeenLastCalledWith(
      {
        resolution: { width: 3840, height: 2160, frameRate: 60 },
        contentHint: "motion",
      },
      { maxBitrate: 20_000_000, maxFramerate: 60 },
    );
    expect(voice.activeScreenShareQuality()).toBe("uhd");
  });

  test("does nothing when not sharing", async () => {
    const settings = settingsWith({ screenShareFrameRate: 30 });
    const voice = await connectedVoice(settings);

    expect(await voice.changeScreenShareQuality("high", 60)).toBe(false);
    expect(settings.screenShareFrameRate).toBe(30);
    expect(voice.activeScreenShareQuality()).toBeUndefined();
  });
});
