import type { RoomOptions } from "livekit-client";
import { vi } from "vitest";

type Listener = (...args: never[]) => unknown;

/**
 * Values of livekit's `DisconnectReason` enum
 */
const DisconnectReason = {
  UNKNOWN_REASON: 0,
  CLIENT_INITIATED: 1,
  DUPLICATE_IDENTITY: 2,
  SERVER_SHUTDOWN: 3,
  PARTICIPANT_REMOVED: 4,
  ROOM_DELETED: 5,
  STATE_MISMATCH: 6,
  JOIN_FAILURE: 7,
  MIGRATION: 8,
  SIGNAL_CLOSE: 9,
  ROOM_CLOSED: 10,
  USER_UNAVAILABLE: 11,
  USER_REJECTED: 12,
} as const;

/**
 * What `set...Enabled()` resolves to: a publication when enabling
 */
const publication = (enabled: boolean) => (enabled ? {} : undefined);

type FakeEncoding = {
  rid?: string;
  active?: boolean;
  scaleResolutionDownBy?: number;
  maxBitrate?: number;
  maxFramerate?: number;
};

/**
 * Stand-in for a screen share's `RTCRtpSender`, by default with livekit's
 * two simulcast layers as published at 720p 30 fps: "q" at half size, then
 * the full-size "h". `getParameters()` hands out a copy, like browsers do;
 * `encodings()` reads what was last set.
 */
export const fakeScreenShareSender = (
  encodings: FakeEncoding[] = [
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
      maxBitrate: 2_000_000,
      maxFramerate: 30,
    },
  ],
) => {
  let parameters = { transactionId: "1", encodings };
  return {
    getParameters: vi.fn(() => structuredClone(parameters)),
    setParameters: vi.fn(async (next: typeof parameters) => {
      parameters = structuredClone(next);
    }),
    encodings: () => parameters.encodings,
  };
};

export type FakeScreenShareSender = ReturnType<typeof fakeScreenShareSender>;

/**
 * Stand-in for the screen-share publication `setScreenShareEnabled(true)`
 * resolves to, with spies for what the voice state calls on it; hand it to
 * `setScreenShareEnabled.mockResolvedValueOnce()`. Its video track has the
 * given sender (none for `null`) and the dimensions it was published at.
 */
export const fakeScreenSharePublication = (
  sender: FakeScreenShareSender | null = fakeScreenShareSender(),
) => ({
  videoTrack: {
    sender: sender ?? undefined,
    lastEncodedDimensions: { width: 1280, height: 720 },
    applyScreenShareConstraints: vi.fn(
      async (_constraints: unknown, _encoding?: unknown) => undefined,
    ),
  },
  on: vi.fn(),
  pauseUpstream: vi.fn(),
  resumeUpstream: vi.fn(),
});

/**
 * Stand-in for a room's local participant; the enabled flags follow the
 * `set...Enabled()` calls
 */
class FakeLocalParticipant {
  isMicrophoneEnabled = false;
  isCameraEnabled = false;
  isScreenShareEnabled = false;

  setMicrophoneEnabled = vi.fn(async (enabled: boolean) => {
    this.isMicrophoneEnabled = enabled;
    return publication(enabled);
  });

  setCameraEnabled = vi.fn(async (enabled: boolean) => {
    this.isCameraEnabled = enabled;
    return publication(enabled);
  });

  setScreenShareEnabled = vi.fn(
    async (enabled: boolean, _options?: unknown, _publishOptions?: unknown) => {
      this.isScreenShareEnabled = enabled;
      return publication(enabled);
    },
  );

  getTrackPublication = vi.fn((_source: string): unknown => undefined);

  unpublishTrack = vi.fn(async (_track: unknown) => undefined);
}

/**
 * Stand-in for a LiveKit room. `connect()` only settles when the test calls
 * `completeConnect()` or `failConnect()`; events are sent with `emit()`.
 */
export class FakeRoom {
  static instances: FakeRoom[] = [];

  options: RoomOptions | undefined;
  connected = false;
  localParticipant = new FakeLocalParticipant();
  remoteParticipants = new Map();

  #listeners = new Map<string, Set<Listener>>();
  #connecting?: { resolve: () => void; reject: (error: unknown) => void };

  /**
   * Construct a room and remember it for the assertions
   */
  constructor(options?: RoomOptions) {
    this.options = options;
    FakeRoom.instances.push(this);
  }

  /**
   * Start connecting; settles on `completeConnect()` or `failConnect()`
   */
  connect = vi.fn(
    (_url: string, _token: string, _options?: unknown) =>
      new Promise<void>((resolve, reject) => {
        this.#connecting = { resolve, reject };
      }),
  );

  /**
   * Let a pending `connect()` succeed, emitting "connected" first like
   * livekit does
   */
  completeConnect() {
    const connecting = this.#connecting;
    if (!connecting) return;
    this.#connecting = undefined;
    this.connected = true;
    this.emit("connected");
    connecting.resolve();
  }

  /**
   * Let a pending `connect()` fail, emitting "disconnected" first like
   * livekit does
   */
  failConnect(error: unknown) {
    const connecting = this.#connecting;
    if (!connecting) return;
    this.#connecting = undefined;
    this.emit("disconnected", DisconnectReason.JOIN_FAILURE);
    connecting.reject(error);
  }

  /**
   * Leave the room, telling the listeners if it was connected
   */
  disconnect = vi.fn(async (_stopTracks?: boolean) => {
    if (!this.connected) return;
    this.connected = false;
    this.emit("disconnected", DisconnectReason.CLIENT_INITIATED);
  });

  /**
   * Register a listener for an event
   */
  addListener(event: string, listener: Listener) {
    const listeners = this.#listeners.get(event) ?? new Set();
    listeners.add(listener);
    this.#listeners.set(event, listeners);
    return this;
  }

  /**
   * Forget all listeners
   */
  removeAllListeners() {
    this.#listeners.clear();
    return this;
  }

  /**
   * Call every listener of the event with the given arguments
   */
  emit(event: string, ...args: unknown[]) {
    for (const listener of [...(this.#listeners.get(event) ?? [])]) {
      listener(...(args as never[]));
    }
    return true;
  }
}

/**
 * Preset shaped like livekit's `VideoPreset`. Unlike livekit, whose
 * `resolution` getter returns a new object each time, these are plain
 * objects, so a test can tell when code mutates a shared preset.
 */
const preset = (
  width: number,
  height: number,
  maxBitrate: number,
  maxFramerate: number,
  priority?: "medium",
) => ({
  resolution: {
    width,
    height,
    frameRate: maxFramerate,
    aspectRatio: width / height,
  },
  encoding: { maxBitrate, maxFramerate, priority },
});

/**
 * Module mock for "livekit-client", for tests only (never import this from
 * app code):
 *
 *   vi.mock("livekit-client", async () => {
 *     const { livekitClientMock } = await import("./testing/fakeLivekit");
 *     return livekitClientMock;
 *   });
 */
export const livekitClientMock = {
  Room: FakeRoom,
  Track: {
    Source: {
      Camera: "camera",
      Microphone: "microphone",
      ScreenShare: "screen_share",
      ScreenShareAudio: "screen_share_audio",
    },
  },
  VideoPresets: {
    h720: preset(1280, 720, 1_700_000, 30),
    h1080: preset(1920, 1080, 3_000_000, 30),
  },
  ScreenSharePresets: {
    h360fps3: preset(640, 360, 200_000, 3, "medium"),
    h360fps15: preset(640, 360, 400_000, 15, "medium"),
    h720fps5: preset(1280, 720, 800_000, 5, "medium"),
    h720fps15: preset(1280, 720, 1_500_000, 15, "medium"),
    h720fps30: preset(1280, 720, 2_000_000, 30, "medium"),
    h1080fps15: preset(1920, 1080, 2_500_000, 15, "medium"),
    h1080fps30: preset(1920, 1080, 5_000_000, 30, "medium"),
    original: preset(0, 0, 7_000_000, 30, "medium"),
  },
  DisconnectReason,
};
