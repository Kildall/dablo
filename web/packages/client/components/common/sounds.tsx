import {
  JSX,
  createContext,
  createEffect,
  onCleanup,
  useContext,
} from "solid-js";
import { useState } from "@revolt/state";

/**
 * Available notification sounds.
 * To add a new sound: add an entry here and place the .mp3 in public/sounds/.
 */
export enum NotificationSound {
  // Voice events
  Join = "voice-join",
  Leave = "voice-leave",
  ScreenShareStart = "screen-share-start",
}

/** Fixed gain level for notification sounds (0.0 - 1.0) */
const NOTIFICATION_GAIN = 0.5;

/**
 * Manages notification sound playback through AudioContext.
 *
 * - Preloads all sounds as AudioBuffers on construction
 * - Routes audio to the user's selected output device via setSinkId()
 * - Plays through a GainNode at a fixed normalized volume
 * - Each play() creates a new AudioBufferSourceNode (allows overlapping/restart)
 */
export class NotificationSoundManager {
  #context: AudioContext;
  #gainNode: GainNode;
  #buffers: Map<NotificationSound, AudioBuffer>;

  constructor() {
    this.#context = new AudioContext();
    this.#gainNode = this.#context.createGain();
    this.#gainNode.gain.value = NOTIFICATION_GAIN;
    this.#gainNode.connect(this.#context.destination);
    this.#buffers = new Map();

    this.#preload();
  }

  /**
   * Fetch and decode all notification sound files into AudioBuffers.
   */
  async #preload(): Promise<void> {
    const entries = Object.values(NotificationSound);
    await Promise.all(
      entries.map(async (sound) => {
        try {
          const response = await fetch(
            `${import.meta.env.BASE_URL}sounds/${sound}.mp3`,
          );
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const arrayBuffer = await response.arrayBuffer();
          const audioBuffer =
            await this.#context.decodeAudioData(arrayBuffer);
          this.#buffers.set(sound, audioBuffer);
        } catch (e) {
          console.warn(`Failed to preload notification sound: ${sound}`, e);
        }
      }),
    );
  }

  /**
   * Set the output device for notification sounds.
   * Falls back silently if setSinkId is not supported.
   */
  setOutputDevice(deviceId: string): void {
    if ("setSinkId" in AudioContext.prototype) {
      (
        this.#context as unknown as { setSinkId: (id: string) => Promise<void> }
      )
        .setSinkId(deviceId)
        .catch(() => {
          // Fallback: browser doesn't support or device unavailable
        });
    }
  }

  /**
   * Play a notification sound. If the AudioContext is suspended (autoplay
   * policy), it resumes first. Each call creates a fresh source node so
   * rapid-fire events overlap cleanly instead of being swallowed.
   */
  play(sound: NotificationSound): void {
    const buffer = this.#buffers.get(sound);
    if (!buffer) return;

    if (this.#context.state === "suspended") {
      this.#context.resume();
    }

    const source = this.#context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.#gainNode);
    source.start();
  }

  /**
   * Clean up the AudioContext when no longer needed.
   */
  dispose(): void {
    this.#gainNode.disconnect();
    this.#context.close();
  }
}

/**
 * SolidJS context for the shared NotificationSoundManager singleton.
 */
const soundManagerContext = createContext<NotificationSoundManager>(
  null as unknown as NotificationSoundManager,
);

/**
 * Provider that creates the NotificationSoundManager singleton and keeps
 * its output device in sync with the user's preferred audio output device.
 *
 * Mount this high in the component tree (above VoiceContext and NotificationsWorker).
 */
export function NotificationSoundContext(props: { children: JSX.Element }) {
  const state = useState();
  const manager = new NotificationSoundManager();

  createEffect(() => {
    const deviceId = state.voice.preferredAudioOutputDevice;
    if (deviceId) {
      manager.setOutputDevice(deviceId);
    }
  });

  onCleanup(() => manager.dispose());

  return (
    <soundManagerContext.Provider value={manager}>
      {props.children}
    </soundManagerContext.Provider>
  );
}

/**
 * Access the shared NotificationSoundManager from any component.
 */
export const useNotificationSounds = () => useContext(soundManagerContext);
