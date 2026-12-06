import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { FakeRoom, fakeScreenSharePublication } from "./testing/fakeLivekit";
import {
  connectedVoice,
  flush,
  latestRoom,
  modals,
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
    modals.openModal.mockClear();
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

  test("audio the user turned off is unpublished before the quality is applied", async () => {
    const voice = await connectedVoice(dontAsk(false));
    const pub = fakeScreenSharePublication();
    const audio = { track: { kind: "audio" } };
    const participant = latestRoom().localParticipant;
    participant.setScreenShareEnabled.mockResolvedValueOnce(pub);
    participant.getTrackPublication.mockReturnValue(audio);

    await voice.toggleScreenshare();
    await flush();

    const apply = pub.videoTrack.applyScreenShareConstraints;
    expect(participant.unpublishTrack).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(participant.unpublishTrack.mock.invocationCallOrder[0]).toBeLessThan(
      apply.mock.invocationCallOrder[0],
    );
  });

  test("a refused quality still unpublishes the audio and shows the error", async () => {
    const voice = await connectedVoice(dontAsk(false));
    const pub = fakeScreenSharePublication();
    const refused = new Error("OverconstrainedError");
    pub.videoTrack.applyScreenShareConstraints.mockRejectedValue(refused);
    const audio = { track: { kind: "audio" } };
    const participant = latestRoom().localParticipant;
    participant.setScreenShareEnabled.mockImplementationOnce(async () => {
      participant.isScreenShareEnabled = true;
      return pub;
    });
    participant.getTrackPublication.mockReturnValue(audio);

    await voice.toggleScreenshare();
    await flush();

    expect(participant.unpublishTrack).toHaveBeenCalledWith(audio.track);
    expect(modals.openModal).toHaveBeenCalledWith({
      type: "error2",
      error: refused,
    });
    expect(voice.screenshare()).toBe(true);
    expect(voice.activeScreenShareQuality()).toBe("qhd");
  });

  test("a quality refused in the settings dialog falls back to the one the share started with", async () => {
    const settings = settingsWith({
      screenShareQualityAsk: true,
      screenShareQuality: "low",
      screenShareFrameRate: 30,
      screenShareAudio: true,
    });
    const voice = await connectedVoice(settings);
    const pub = fakeScreenSharePublication();
    const apply = pub.videoTrack.applyScreenShareConstraints;
    const refused = new Error("OverconstrainedError");
    apply.mockRejectedValueOnce(refused);
    const audio = {
      track: { kind: "audio" },
      pauseUpstream: vi.fn(),
      resumeUpstream: vi.fn(),
    };
    const participant = latestRoom().localParticipant;
    participant.setScreenShareEnabled.mockImplementationOnce(async () => {
      participant.isScreenShareEnabled = true;
      return pub;
    });
    participant.getTrackPublication.mockReturnValue(audio);

    await voice.toggleScreenshare();
    await flush();
    const dialog = modals.openModal.mock.calls[0][0];
    expect(dialog.type).toBe("screen_share_settings");
    expect(apply).not.toHaveBeenCalled();

    // the user picks 4K without audio
    await dialog.callback("uhd", false);
    await flush();

    expect(participant.unpublishTrack).toHaveBeenCalledWith(audio.track);
    expect(apply).toHaveBeenCalledTimes(2);
    expect(apply.mock.calls[0][0]).toMatchObject({
      resolution: { width: 3840, height: 2160 },
    });
    expect(apply.mock.calls[1][0]).toMatchObject({
      resolution: { width: 1280, height: 720 },
    });
    expect(voice.activeScreenShareQuality()).toBe("low");
    expect(modals.openModal).toHaveBeenLastCalledWith({
      type: "error2",
      error: refused,
    });
  });

  test("the desktop picker's sources reach its dialog and its frame rate is applied", async () => {
    const settings = settingsWith({
      screenShareQualityAsk: true,
      screenShareQuality: "low",
      screenShareFrameRate: 30,
      screenShareAudio: true,
    });
    let offer: (sources: unknown[]) => void = () => {};
    const native = {
      onceScreenPicker: vi.fn((cb: (sources: unknown[]) => void) => {
        offer = cb;
      }),
      screenPickerCallback: vi.fn(),
    };
    vi.stubGlobal("window", { native });

    const sources = [
      { idx: 0, name: "Screen 1", isFullScreen: true, thumbnail: "data:a" },
      { idx: 1, name: "Editor", isFullScreen: false, image: "data:b" },
    ];
    const voice = await connectedVoice(settings);
    const pub = fakeScreenSharePublication();
    const participant = latestRoom().localParticipant;
    participant.setScreenShareEnabled.mockImplementationOnce(async () => {
      // the desktop app asks the page to pick while the capture is pending
      offer(sources);
      const dialog = modals.openModal.mock.calls[0][0];
      expect(dialog.type).toBe("screen_share_picker");
      expect(dialog.sources).toEqual(sources);
      // the dialog stores the picked frame rate, then answers
      (settings as { screenShareFrameRate: number }).screenShareFrameRate = 60;
      dialog.callback(1, "high", false);
      participant.isScreenShareEnabled = true;
      return pub;
    });

    await voice.toggleScreenshare();
    await flush();

    expect(native.screenPickerCallback).toHaveBeenCalledWith(1, false);
    // no second dialog after the picker
    expect(modals.openModal).toHaveBeenCalledTimes(1);
    const apply = pub.videoTrack.applyScreenShareConstraints;
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith(
      {
        resolution: { width: 1920, height: 1080, frameRate: 60 },
        contentHint: "motion",
      },
      { maxBitrate: 8_000_000, maxFramerate: 60 },
    );
  });
});
