import {
  Accessor,
  JSX,
  Setter,
  batch,
  createContext,
  createSignal,
  useContext,
} from "solid-js";
import { RoomContext } from "solid-livekit-components";

import {
  AudioPresets,
  DisconnectReason,
  LocalAudioTrack,
  Room,
  RoomEvent,
  Track,
} from "livekit-client";
import { Channel } from "stoat.js";

import {
  NotificationSound,
  NotificationSoundManager,
  useNotificationSounds,
} from "@revolt/common/sounds";
import { useState } from "@revolt/state";
import { Voice as VoiceSettings } from "@revolt/state/stores/Voice";
import { VoiceCallCardContext } from "@revolt/ui/components/features/voice/callCard/VoiceCallCard";

import { ToastContainer } from "@revolt/ui/components/design";

import { InRoom } from "./components/InRoom";
import { RoomAudioManager } from "./components/RoomAudioManager";
import { RNNoiseProcessor } from "./processors/RNNoiseProcessor";
import type {
  ScreenShareFrameRate,
  ScreenShareResolution,
} from "./screenSharePresets";
import { getScreenSharePreset } from "./screenSharePresets";

type State =
  | "READY"
  | "DISCONNECTED"
  | "CONNECTING"
  | "CONNECTED"
  | "RECONNECTING";

class Voice {
  #settings: VoiceSettings;
  #sounds: NotificationSoundManager;
  #reconnectAttempts = 0;
  #maxReconnectAttempts = 5;
  #reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  #lastElectronSourceId: string | undefined;

  channel: Accessor<Channel | undefined>;
  #setChannel: Setter<Channel | undefined>;

  room: Accessor<Room | undefined>;
  #setRoom: Setter<Room | undefined>;

  state: Accessor<State>;
  #setState: Setter<State>;

  deafen: Accessor<boolean>;
  #setDeafen: Setter<boolean>;

  microphone: Accessor<boolean>;
  #setMicrophone: Setter<boolean>;

  video: Accessor<boolean>;
  #setVideo: Setter<boolean>;

  screenshare: Accessor<boolean>;
  #setScreenshare: Setter<boolean>;

  constructor(voiceSettings: VoiceSettings, sounds: NotificationSoundManager) {
    this.#settings = voiceSettings;
    this.#sounds = sounds;

    const [channel, setChannel] = createSignal<Channel>();
    this.channel = channel;
    this.#setChannel = setChannel;

    const [room, setRoom] = createSignal<Room>();
    this.room = room;
    this.#setRoom = setRoom;

    const [state, setState] = createSignal<State>("READY");
    this.state = state;
    this.#setState = setState;

    const [deafen, setDeafen] = createSignal<boolean>(false);
    this.deafen = deafen;
    this.#setDeafen = setDeafen;

    const [microphone, setMicrophone] = createSignal(false);
    this.microphone = microphone;
    this.#setMicrophone = setMicrophone;

    const [video, setVideo] = createSignal(false);
    this.video = video;
    this.#setVideo = setVideo;

    const [screenshare, setScreenshare] = createSignal(false);
    this.screenshare = screenshare;
    this.#setScreenshare = setScreenshare;
  }

  async connect(channel: Channel, auth?: { url: string; token: string }) {
    this.#cleanup();

    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
      publishDefaults: {
        audioPreset: AudioPresets.musicHighQuality,
      },
      audioCaptureDefaults: {
        deviceId: this.#settings.preferredAudioInputDevice,
        echoCancellation: this.#settings.echoCancellation,
        noiseSuppression: this.#settings.noiseSupression,
      },
      audioOutput: {
        deviceId: this.#settings.preferredAudioOutputDevice,
      },
    });

    batch(() => {
      this.#setRoom(room);
      this.#setChannel(channel);
      this.#setState("CONNECTING");

      this.#setMicrophone(false);
      this.#setDeafen(false);
      this.#setVideo(false);
      this.#setScreenshare(false);
    });

    room.addListener("connected", () => {
      this.#setState("CONNECTED");
      this.#reconnectAttempts = 0;
    });
    room.addListener("reconnecting", () => this.#setState("RECONNECTING"));
    room.addListener("signalReconnecting", () =>
      this.#setState("RECONNECTING"),
    );
    room.addListener("reconnected", () => {
      this.#setState("CONNECTED");
      this.#reconnectAttempts = 0;
    });
    room.addListener("disconnected", (reason) =>
      this.#handleDisconnect(reason),
    );

    room.addListener("localTrackUnpublished", () => {
      this.#setVideo(room.localParticipant.isCameraEnabled);
      this.#setScreenshare(room.localParticipant.isScreenShareEnabled);
      if (!room.localParticipant.isScreenShareEnabled) {
        this.#lastElectronSourceId = undefined;
      }
    });

    room.on(RoomEvent.ParticipantConnected, () => {
      this.#sounds.play(NotificationSound.Join);
    });

    room.on(RoomEvent.ParticipantDisconnected, () => {
      this.#sounds.play(NotificationSound.Leave);
    });

    room.on(RoomEvent.TrackPublished, (publication) => {
      if (publication.source === Track.Source.ScreenShare) {
        this.#sounds.play(NotificationSound.ScreenShareStart);
      }
    });

    if (!auth) {
      auth = await channel.joinCall("worldwide");
    }

    await room.connect(auth.url, auth.token, {
      autoSubscribe: false,
    });

    if (this.speakingPermission) {
      room.localParticipant
        .setMicrophoneEnabled(true)
        .then(async (pub) => {
          this.#setMicrophone(typeof pub !== "undefined");
          if (pub?.track && this.#settings.rnnoiseEnabled) {
            try {
              await (pub.track as LocalAudioTrack).setProcessor(
                new RNNoiseProcessor(),
              );
            } catch (err) {
              console.warn(
                "[RNNoise] Failed to initialize noise suppression:",
                err,
              );
            }
          }
        })
        .catch((err) =>
          console.warn("[Voice] Error enabling microphone:", err),
        );
    }
  }

  #handleDisconnect(reason?: DisconnectReason) {
    // Intentional disconnects — don't reconnect
    if (
      reason === DisconnectReason.DUPLICATE_IDENTITY ||
      reason === DisconnectReason.PARTICIPANT_REMOVED ||
      reason === DisconnectReason.ROOM_DELETED ||
      reason === DisconnectReason.CLIENT_INITIATED
    ) {
      this.#cleanup();
      return;
    }

    // SDK gave up — attempt application-level reconnect
    this.#setState("DISCONNECTED");
    this.#attemptReconnect();
  }

  #attemptReconnect() {
    const channel = this.channel();
    if (!channel || this.#reconnectAttempts >= this.#maxReconnectAttempts) {
      this.#cleanup();
      return;
    }

    this.#reconnectAttempts++;
    const delay = Math.min(
      1000 * Math.pow(2, this.#reconnectAttempts - 1),
      16000,
    );

    this.#reconnectTimer = setTimeout(async () => {
      try {
        this.#setState("RECONNECTING");
        const auth = await channel.joinCall("worldwide");
        await this.connect(channel, auth);
      } catch (e) {
        this.#attemptReconnect();
      }
    }, delay);
  }

  #cleanup() {
    this.#reconnectAttempts = 0;
    this.#lastElectronSourceId = undefined;
    clearTimeout(this.#reconnectTimer);
    const room = this.room();
    if (room) {
      room.removeAllListeners();
      room.disconnect();
    }
    batch(() => {
      this.#setState("READY");
      this.#setRoom(undefined);
      this.#setChannel(undefined);
    });
  }

  disconnect() {
    this.#cleanup();
  }

  async toggleDeafen() {
    this.#setDeafen((s) => !s);
  }

  async toggleMute() {
    const room = this.room();
    if (!room) throw "invalid state";
    await room.localParticipant.setMicrophoneEnabled(
      !room.localParticipant.isMicrophoneEnabled,
    );

    this.#setMicrophone(room.localParticipant.isMicrophoneEnabled);
  }

  async toggleCamera(): Promise<{ success: boolean; error?: string }> {
    const room = this.room();
    if (!room) return { success: false, error: "not_connected" };
    try {
      await room.localParticipant.setCameraEnabled(
        !room.localParticipant.isCameraEnabled,
      );
      this.#setVideo(room.localParticipant.isCameraEnabled);
      return { success: true };
    } catch (e) {
      this.#setVideo(room.localParticipant.isCameraEnabled);
      if (e instanceof Error && e.name === "NotAllowedError") {
        return { success: false, error: "permission_denied" };
      }
      if (e instanceof Error && e.name === "NotFoundError") {
        return { success: false, error: "no_device" };
      }
      return { success: false, error: "unknown" };
    }
  }

  async toggleScreenshare(options?: {
    audio?: boolean;
    sourceId?: string;
    resolution?: ScreenShareResolution;
    frameRate?: ScreenShareFrameRate;
  }): Promise<{ success: boolean; error?: string }> {
    const room = this.room();
    if (!room) return { success: false, error: "not_connected" };
    try {
      if (options?.sourceId) {
        await room.localParticipant.setScreenShareEnabled(true, {
          audio: options?.audio,
          video: {
            mandatory: {
              chromeMediaSourceId: options.sourceId,
            },
          } as any,
        });
      } else {
        const enabling = !room.localParticipant.isScreenShareEnabled;
        if (enabling && options?.resolution && options?.frameRate) {
          const preset = getScreenSharePreset(
            options.resolution,
            options.frameRate,
          );
          await room.localParticipant.setScreenShareEnabled(
            true,
            {
              audio: options.audio,
              ...(preset.width && preset.height
                ? {
                    resolution: {
                      width: preset.width,
                      height: preset.height,
                      frameRate: options.frameRate,
                    },
                  }
                : {}),
            },
            {
              screenShareEncoding: preset.encoding,
            },
          );
        } else {
          await room.localParticipant.setScreenShareEnabled(
            !room.localParticipant.isScreenShareEnabled,
            options ? { audio: options.audio } : undefined,
          );
        }
      }
      this.#setScreenshare(room.localParticipant.isScreenShareEnabled);
      return { success: true };
    } catch (e) {
      this.#setScreenshare(room.localParticipant.isScreenShareEnabled);
      if (e instanceof Error && e.name === "NotAllowedError") {
        return { success: false, error: "permission_denied" };
      }
      return { success: false, error: "unknown" };
    }
  }

  setLastElectronSourceId(id: string | undefined) {
    this.#lastElectronSourceId = id;
  }

  get hasElectronSourceId(): boolean {
    return !!this.#lastElectronSourceId;
  }

  async restartScreenshare(options: {
    resolution: ScreenShareResolution;
    frameRate: ScreenShareFrameRate;
  }): Promise<{ success: boolean; error?: string }> {
    const room = this.room();
    if (!room || !room.localParticipant.isScreenShareEnabled) {
      return { success: false, error: "not_sharing" };
    }

    try {
      const savedSourceId = this.#lastElectronSourceId;
      await room.localParticipant.setScreenShareEnabled(false);
      this.#setScreenshare(false);

      if (savedSourceId) {
        try {
          await (window as any).native?.selectScreenSource?.(savedSourceId);
        } catch {
          // Source selection failed, fall through to normal toggle
        }
      }

      return await this.toggleScreenshare({
        resolution: options.resolution,
        frameRate: options.frameRate,
      });
    } catch (e) {
      this.#setScreenshare(room.localParticipant.isScreenShareEnabled);
      return { success: false, error: "unknown" };
    }
  }

  async toggleRNNoise() {
    const room = this.room();
    if (!room) return;

    const pub = room.localParticipant.getTrackPublication(
      Track.Source.Microphone,
    );
    const track = pub?.track;
    if (!(track instanceof LocalAudioTrack)) return;

    if (this.#settings.rnnoiseEnabled) {
      try {
        await track.setProcessor(new RNNoiseProcessor());
      } catch (err) {
        console.warn("[RNNoise] Failed to toggle noise suppression:", err);
      }
    } else {
      try {
        await track.stopProcessor();
      } catch (err) {
        console.warn("[RNNoise] Failed to stop noise suppression:", err);
        // LiveKit's internalStopProcessor calls applyConstraints() on the
        // original track after destroying the processor. If that throws
        // OverconstrainedError, the processor is already gone but the
        // sender is still pointing at the stopped processedTrack.
        // Recover by restarting the microphone entirely.
        if (
          err instanceof DOMException &&
          err.name === "OverconstrainedError"
        ) {
          try {
            await room.localParticipant.setMicrophoneEnabled(false);
            await room.localParticipant.setMicrophoneEnabled(true);
            this.#setMicrophone(true);
          } catch (restartErr) {
            console.warn(
              "[RNNoise] Mic restart after processor stop failed:",
              restartErr,
            );
          }
        }
      }
    }
  }

  getConnectedUser(userId: string) {
    return this.room()?.getParticipantByIdentity(userId);
  }

  get listenPermission() {
    return !!this.channel()?.havePermission("Listen");
  }

  get speakingPermission() {
    return !!this.channel()?.havePermission("Speak");
  }

  get videoPermission() {
    return !!this.channel()?.havePermission("Video");
  }
}

const voiceContext = createContext<Voice>(null as unknown as Voice);

/**
 * Mount global voice context and room audio manager
 */
export function VoiceContext(props: { children: JSX.Element }) {
  const state = useState();
  const sounds = useNotificationSounds();
  const voice = new Voice(state.voice, sounds);

  return (
    <voiceContext.Provider value={voice}>
      <RoomContext.Provider value={voice.room}>
        <VoiceCallCardContext>{props.children}</VoiceCallCardContext>
        <InRoom>
          <RoomAudioManager />
        </InRoom>
        <ToastContainer />
      </RoomContext.Provider>
    </voiceContext.Provider>
  );
}

export const useVoice = () => useContext(voiceContext);
