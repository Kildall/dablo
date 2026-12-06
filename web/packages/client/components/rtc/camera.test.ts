import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { FakeRoom } from "./testing/fakeLivekit";
import {
  channel,
  connectedVoice,
  createVoice,
  flush,
  latestRoom,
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
 * Error shaped like the DOMException getUserMedia rejects with
 */
const mediaError = (name: string) => new DOMException(name, name);

/**
 * The local participant of the room created last
 */
const participant = () => latestRoom().localParticipant;

describe("Voice: toggling the camera", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeRoom.instances = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response())),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  test("NotAllowedError → permission_denied", async () => {
    const voice = await connectedVoice();
    // the camera is on although video() does not know it yet
    participant().isCameraEnabled = true;
    expect(voice.video()).toBe(false);
    participant().setCameraEnabled.mockRejectedValueOnce(
      mediaError("NotAllowedError"),
    );

    expect(await voice.toggleCamera()).toEqual({
      success: false,
      error: "permission_denied",
    });
    expect(participant().setCameraEnabled).toHaveBeenLastCalledWith(false);
    // after the failure video() follows the participant
    expect(voice.video()).toBe(true);
  });

  test("NotFoundError → no_device", async () => {
    const voice = await connectedVoice();
    participant().setCameraEnabled.mockRejectedValueOnce(
      mediaError("NotFoundError"),
    );

    expect(await voice.toggleCamera()).toEqual({
      success: false,
      error: "no_device",
    });
    expect(voice.video()).toBe(false);
  });

  test("other errors → unknown", async () => {
    const voice = await connectedVoice();
    await voice.toggleCamera();
    expect(voice.video()).toBe(true);

    // turning it off fails, so the camera stays on
    participant().setCameraEnabled.mockRejectedValueOnce(
      new Error("device busy"),
    );

    expect(await voice.toggleCamera()).toEqual({
      success: false,
      error: "unknown",
    });
    expect(participant().isCameraEnabled).toBe(true);
    expect(voice.video()).toBe(true);
  });

  test("success → { success: true } and video() true", async () => {
    const voice = await connectedVoice();

    expect(await voice.toggleCamera()).toEqual({ success: true });
    expect(participant().setCameraEnabled).toHaveBeenLastCalledWith(true);
    expect(voice.video()).toBe(true);
  });

  test("no room → not_connected", async () => {
    const voice = createVoice();

    expect(await voice.toggleCamera()).toEqual({
      success: false,
      error: "not_connected",
    });
    expect(voice.video()).toBe(false);
  });

  test("no error modal is opened", async () => {
    const voice = await connectedVoice();
    const camera = participant().setCameraEnabled;
    camera.mockRejectedValueOnce(mediaError("NotAllowedError"));
    camera.mockRejectedValueOnce(mediaError("NotFoundError"));
    camera.mockRejectedValueOnce(new Error("device busy"));

    await voice.toggleCamera();
    await voice.toggleCamera();
    await voice.toggleCamera();

    expect(camera).toHaveBeenCalledTimes(3);
    expect(voice["openModal"]).not.toHaveBeenCalled();
  });

  test("videoPermission follows the channel's Video permission", async () => {
    const voice = createVoice();
    expect(voice.videoPermission).toBe(false);

    const a = channel("a");
    a.havePermission.mockImplementation((name) => name !== "Video");
    const joining = voice.connect(a as never);
    a.finishJoin();
    await flush();
    latestRoom().completeConnect();
    await joining;

    expect(voice.videoPermission).toBe(false);
    expect(a.havePermission).toHaveBeenLastCalledWith("Video");

    a.havePermission.mockReturnValue(true);
    expect(voice.videoPermission).toBe(true);
  });
});
