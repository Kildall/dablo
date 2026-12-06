import {
  Accessor,
  batch,
  createContext,
  createEffect,
  createRoot,
  createSignal,
  JSX,
  Setter,
  useContext,
} from "solid-js";
import {
  RoomContext,
  TrackReferenceOrPlaceholder,
  useTracks,
} from "solid-livekit-components";

import { Channel } from "@stoat/lib";
import {
  type DisconnectReason,
  LocalTrackPublication,
  Room,
  ScreenSharePresets,
  Track,
  VideoPresets,
} from "livekit-client";

import { SoundController, useSound } from "@revolt/client";
import { useInstance } from "@revolt/instance";
import { ModalController, useModals } from "@revolt/modal";
import { useState } from "@revolt/state";
import {
  NoiseSuppresionState,
  ScreenShareFrameRate,
  ScreenShareQualityName,
  Voice as VoiceSettings,
} from "@revolt/state/stores/Voice";
import { VoiceCallCardContext } from "@revolt/ui/components/features/voice/callCard/VoiceCallCard";

import { Device, useDevice } from "@revolt/common";
import { InRoom } from "./components/InRoom";
import { RoomAudioManager } from "./components/RoomAudioManager";
import {
  RECONNECT_STEP_TIMEOUT_MS,
  Reconnector,
  shouldReconnect,
  withTimeout,
} from "./reconnect";
import {
  buildScreenShareQualities,
  ScreenShareQuality,
} from "./screenShareQualities";
import { applyScreenShareEncoding } from "./senderEncoding";
import { VoiceProcessor } from "./VoiceProcessor";

/**
 * Track list while not in a room
 */
const NO_TRACKS: Accessor<TrackReferenceOrPlaceholder[]> = () => [];

type State =
  | "READY"
  | "DISCONNECTED"
  | "CONNECTING"
  | "CONNECTED"
  | "RECONNECTING";

export type VoiceLayout = "fullscreen" | "expanded" | "collapsed" | undefined;

export type ToggleCameraResult =
  | { success: true }
  | {
      success: false;
      error: "not_connected" | "permission_denied" | "no_device" | "unknown";
    };

/**
 * Voice call state and controls
 */
export class Voice {
  #settings: VoiceSettings;

  channel: Accessor<Channel | undefined>;
  #setChannel: Setter<Channel | undefined>;

  room: Accessor<Room | undefined>;
  #setRoom: Setter<Room | undefined>;

  /**
   * Camera and screen share tracks of the current room. The accessor is the
   * same for the life of this object and reactive to the room being replaced,
   * so a view that stays mounted through a reconnect shows the new room's
   * tracks.
   */
  vidTracks: Accessor<TrackReferenceOrPlaceholder[]>;
  #roomTracks: Accessor<Accessor<TrackReferenceOrPlaceholder[]>>;
  #setRoomTracks: Setter<Accessor<TrackReferenceOrPlaceholder[]>>;
  #disposeRoomTracks: (() => void) | undefined;

  state: Accessor<State>;
  #setState: Setter<State>;

  deafen: Accessor<boolean>;
  microphone: Accessor<boolean>;

  video: Accessor<boolean>;
  #setVideo: Setter<boolean>;

  screenshare: Accessor<boolean>;
  #setScreenshare: Setter<boolean>;

  activeScreenShareQuality: Accessor<ScreenShareQualityName | undefined>;
  #setActiveScreenShareQuality: Setter<ScreenShareQualityName | undefined>;

  layout: Accessor<VoiceLayout>;
  #setLayout: Setter<VoiceLayout>;

  focusId: Accessor<string | undefined>;
  #setFocus: Setter<string | undefined>;

  showBar: Accessor<boolean>;
  #setShowBar: Setter<boolean>;

  private sound: SoundController;
  private device: Device;

  private openModal;
  private config;
  private limits;
  private screenShareTracks: Set<string>;
  private voiceProcessor?: VoiceProcessor;
  #reconnector = new Reconnector(() => this.#reconnect());

  constructor(
    voiceSettings: VoiceSettings,
    modals: ModalController,
    sound: SoundController,
    device: Device,
  ) {
    this.#settings = voiceSettings;
    this.sound = sound;
    this.device = device;

    const [channel, setChannel] = createSignal<Channel>();
    this.channel = channel;
    this.#setChannel = setChannel;

    const [room, setRoom] = createSignal<Room>();
    this.room = room;
    this.#setRoom = setRoom;

    const [roomTracks, setRoomTracks] =
      createSignal<Accessor<TrackReferenceOrPlaceholder[]>>(NO_TRACKS);
    this.#roomTracks = roomTracks;
    this.#setRoomTracks = setRoomTracks;
    this.vidTracks = () => this.#roomTracks()();

    const [state, setState] = createSignal<State>("READY");
    this.state = state;
    this.#setState = setState;

    this.deafen = () => voiceSettings.deafen;
    this.microphone = () => voiceSettings.micOn && !voiceSettings.deafen;

    const [video, setVideo] = createSignal(false);
    this.video = video;
    this.#setVideo = setVideo;

    const [screenshare, setScreenshare] = createSignal(false);
    this.screenshare = screenshare;
    this.#setScreenshare = setScreenshare;

    const [activeScreenShareQuality, setActiveScreenShareQuality] =
      createSignal<ScreenShareQualityName>();
    this.activeScreenShareQuality = activeScreenShareQuality;
    this.#setActiveScreenShareQuality = setActiveScreenShareQuality;

    const [layout, setLayout] = createSignal<VoiceLayout>();
    this.layout = layout;
    this.#setLayout = setLayout;

    const [focus, setFocus] = createSignal<string>();
    this.focusId = focus;
    this.#setFocus = setFocus;

    const [showBar, setShowBar] = createSignal(true);
    this.showBar = showBar;
    this.#setShowBar = setShowBar;

    const inst = useInstance();
    this.config = inst.config;
    this.limits = inst.limits;
    this.openModal = modals.openModal;

    this.screenShareTracks = new Set();

    // Setup settings listeners
    this.settingsListeners();
  }

  // Dynamically set echo cancellation and gain control when the settings are changed
  // These functions are needed to maintain reactivity. Don't ask me why but if you make them not functions it breaks.
  private settingsListeners() {
    const getSettings = () => this.#settings;

    const setEchoCancellation = (echoCancellation: boolean) => {
      const track = this.getMicrophoneTrack()?.audioTrack;
      if (track) {
        track.constraints.echoCancellation = echoCancellation;
      }
    };

    const setAutoGainControl = (autoGainControl: boolean) => {
      const track = this.getMicrophoneTrack()?.audioTrack;
      if (track) {
        track.constraints.autoGainControl = autoGainControl;
      }
    };

    const setNoiseSuppression = (noiseSuppression: NoiseSuppresionState) => {
      const track = this.getMicrophoneTrack()?.audioTrack;
      if (track) {
        if (noiseSuppression === "browser") {
          track.constraints.noiseSuppression = true;
          //@ts-expect-error voiceIsolation is not yet standard, but it supported by livekit and most chromium based browsers, including electron.
          track.constraints.voiceIsolation = true;
        } else {
          track.constraints.noiseSuppression = false;
          //@ts-expect-error voiceIsolation is not yet standard, but it supported by livekit and most chromium based browsers, including electron.
          track.constraints.voiceIsolation = false;
        }
      }
    };

    const restartTrack = () => {
      const track = this.getMicrophoneTrack()?.audioTrack;
      if (track) {
        track.restartTrack();
      }
    };

    createEffect(() => {
      setEchoCancellation(getSettings().echoCancellation ?? true);
      setAutoGainControl(getSettings().autoGainControl ?? true);
      setNoiseSuppression(getSettings().noiseSupression ?? "browser");
      restartTrack();
    });
  }

  async connect(channel: Channel, auth?: { url: string; token: string }) {
    this.disconnect();
    await this.#open(channel, { auth, reconnect: false, retryJoin: true });
  }

  /**
   * Build a room for the channel and connect it, for a new call or to
   * replace a dropped room
   * @returns whether the room connected and is still the current one
   */
  async #open(
    channel: Channel,
    opts: {
      auth?: { url: string; token: string };
      reconnect: boolean;
      /**
       * Whether a first join that fails before ever connecting is tried
       * once more
       */
      retryJoin?: boolean;
    },
  ): Promise<boolean> {
    let auth = opts.auth;
    // why the room closed while it was still connecting, if it did
    const joining: { closed?: { reason?: DisconnectReason } } = {};

    this.device.setWakeLocked();

    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
      audioCaptureDefaults: {
        deviceId: this.#settings.preferredAudioInputDevice,
        echoCancellation: this.#settings.echoCancellation,
        noiseSuppression: this.#settings.noiseSupression === "browser",
        autoGainControl: this.#settings.autoGainControl,
        voiceIsolation: this.#settings.noiseSupression === "browser",
      },
      audioOutput: {
        deviceId: this.#settings.preferredAudioOutputDevice,
      },
      videoCaptureDefaults: {
        // TODO: Support higher resolutions based on limits
        resolution: VideoPresets.h720.resolution,
        deviceId: this.#settings.preferredVideoDevice,
      },
      publishDefaults: {
        videoEncoding: VideoPresets.h720.encoding,
        screenShareEncoding: ScreenSharePresets.h720fps30.encoding,
      },
    });

    batch(() => {
      this.#watchTracks(room);
      this.#setRoom(room);
      this.#setChannel(channel);
      this.#setState(opts.reconnect ? "RECONNECTING" : "CONNECTING");
      this.#setVideo(false);
      this.#setScreenshare(false);
      this.#setActiveScreenShareQuality();
    });

    room.addListener("connected", () => {
      this.#setState("CONNECTED");
      // stay silent while deafened; only record micOn when enabling it
      const enable = this.#settings.micOn && !this.#settings.deafen;
      if (this.speakingPermission)
        room.localParticipant.setMicrophoneEnabled(enable).then((track) => {
          if (enable) this.#settings.micOn = track != null;
        });
      for (const p of room.remoteParticipants.values()) {
        const screenShareTrack = p.getTrackPublication(
          Track.Source.ScreenShare,
        );
        if (screenShareTrack) {
          this.screenShareTracks.add(screenShareTrack.trackSid);
        }
      }
      // a rebuilt room is the same call: no join sound
      if (!opts.reconnect) this.sound.playSound("userJoinVoice");
    });

    room.addListener("disconnected", (reason) => {
      if (this.room() !== room) return;
      if (this.state() === "CONNECTING") joining.closed = { reason };
      const inCall =
        this.state() === "CONNECTED" || this.state() === "RECONNECTING";
      if (inCall && shouldReconnect(reason)) this.#retry();
      else this.#giveUp();
    });

    room.addListener("reconnecting", () => this.#setState("RECONNECTING"));
    room.addListener("signalReconnecting", () =>
      this.#setState("RECONNECTING"),
    );
    room.addListener("reconnected", () => {
      this.#setState("CONNECTED");
      this.#reconnector.succeeded();
      // Mute or Deafen pressed while the connection was away only changed
      // the settings: publish what they ask for now
      const enable = this.#settings.micOn && !this.#settings.deafen;
      if (
        this.speakingPermission &&
        room.localParticipant.isMicrophoneEnabled !== enable
      )
        room.localParticipant
          .setMicrophoneEnabled(enable)
          .catch((e) => this.onErr(e));
    });

    room.addListener("localTrackPublished", (pub) => {
      if (pub.audioTrack && pub.audioTrack.source === Track.Source.Microphone) {
        if (!pub.audioTrack.getProcessor()) {
          pub.audioTrack?.setProcessor(
            (this.voiceProcessor = new VoiceProcessor(this.#settings)),
          );
        }
      }
    });

    room.addListener("participantConnected", () => {
      this.sound.playSound("userJoinVoice");
    });

    room.addListener("participantDisconnected", () => {
      this.sound.playSound("userLeaveVoice");
    });

    room.addListener("trackPublished", (pub) => {
      if (pub.source === Track.Source.ScreenShare) {
        pub.once("subscribed", (track) => {
          // Play the sound once playback starts, which might be quite a bit after subscription
          // as it starts paused for the screen share settings modal.
          track.once("videoPlaybackStarted", () => {
            this.sound.playSound("streamStart");
            if (track.sid) {
              this.screenShareTracks.add(track.sid);
            }
          });
        });
      }
    });

    room.addListener("trackUnpublished", (unpub) => {
      if (this.screenShareTracks.has(unpub.trackSid)) {
        this.sound.playSound("streamEnd");
        this.screenShareTracks.delete(unpub.trackSid);
      }
    });

    // Another connect() or disconnect() may run while this one is waiting,
    // e.g. when quickly switching channels. Stop as soon as this room is no
    // longer the current one, so it can't stay connected in the background.
    const isCurrent = () => this.room() === room;

    // A reconnect attempt limits both requests: one the network swallows
    // fails the attempt instead of leaving the call "Reconnecting" for good
    const limit = opts.reconnect ? RECONNECT_STEP_TIMEOUT_MS : undefined;

    // Gather latency
    const selected = await withTimeout(
      (signal) =>
        Promise.any(
          this.config.features.livekit.nodes.map(async (node) => {
            return fetch(node.public_url.replace("wss", "https"), {
              signal,
            }).then(() => {
              return node.name;
            });
          }),
        ),
      limit,
    );
    if (!isCurrent()) return false;

    if (!auth) {
      auth = await withTimeout(() => channel.joinCall(selected), limit);
      if (!isCurrent()) return false;
    }

    try {
      await room.connect(auth.url, auth.token, {
        autoSubscribe: false,
      });
    } catch (error) {
      // A first join now and then closes before it ever connects and works
      // when repeated: try once more, with a new room and a new token. Not
      // when the user left or joined elsewhere meanwhile, nor when the
      // server refused the join.
      if (
        opts.retryJoin &&
        isCurrent() &&
        joining.closed &&
        shouldReconnect(joining.closed.reason)
      ) {
        room.removeAllListeners();
        room.disconnect();
        return this.#open(channel, { reconnect: false });
      }
      throw error;
    } finally {
      // disconnect() may have been called while connecting
      if (!isCurrent()) room.disconnect();
    }

    return isCurrent();
  }

  /**
   * Follow the given room's camera and screen share tracks and stop
   * following the previous room's; follow nothing when no room is given.
   *
   * The subscription lives in a root of its own, disposed when the room is
   * replaced or left: rooms are also replaced from the reconnect timer,
   * where no component owns what is created.
   */
  #watchTracks(room?: Room) {
    this.#disposeRoomTracks?.();
    this.#disposeRoomTracks = undefined;

    if (!room) {
      this.#setRoomTracks(() => NO_TRACKS);
      return;
    }

    const tracks = createRoot((dispose) => {
      this.#disposeRoomTracks = dispose;
      return useTracks(
        [
          { source: Track.Source.Camera, withPlaceholder: true },
          { source: Track.Source.ScreenShare, withPlaceholder: false },
        ],
        { room, onlySubscribed: false },
      );
    });
    this.#setRoomTracks(() => tracks);
  }

  /**
   * The current room dropped: rebuild it after a backoff, or give up once
   * every attempt is used
   */
  #retry() {
    if (this.#reconnector.schedule()) this.#setState("RECONNECTING");
    else this.#giveUp();
  }

  /**
   * Stop trying, keeping the channel so the call card shows "Disconnected"
   */
  #giveUp() {
    this.#reconnector.cancel();
    this.#setState("DISCONNECTED");
    this.device.releaseWakeLock();
  }

  /**
   * One reconnect attempt: replace the dropped room with a new one
   */
  async #reconnect(): Promise<boolean> {
    const channel = this.channel();
    const dropped = this.room();
    if (!channel || !dropped) return false;

    dropped.removeAllListeners();
    dropped.disconnect();

    const opening = this.#open(channel, { reconnect: true });
    const room = this.room(); // #open sets it before its first await
    return opening.catch(() => {
      // failed before the room could report it, e.g. fetching the token
      if (this.room() === room && this.state() === "RECONNECTING")
        this.#retry();
      return false;
    });
  }

  disconnect() {
    this.#reconnector.cancel();
    this.device.releaseWakeLock();
    try {
      const room = this.room();
      if (!room) return;

      room.removeAllListeners();
      room.disconnect();

      batch(() => {
        this.#setState("READY");
        this.#setRoom();
        this.#setChannel();
        this.#setLayout();
        this.#setActiveScreenShareQuality();
        this.#watchTracks();
      });

      this.screenShareTracks = new Set();

      this.sound.playSound("userLeaveVoice");
    } catch (e) {
      this.onErr(e);
    }
  }

  /**
   * Whether the current room can publish. It cannot while a call is
   * connecting or reconnecting: during backoff it is the dropped room, during
   * an attempt a room that has not joined yet.
   */
  #canPublish() {
    return this.state() === "CONNECTED";
  }

  async toggleDeafen(fromMute?: boolean) {
    try {
      const room = this.room();
      if (!room) throw "invalid state";

      if (!this.#canPublish()) {
        // only the settings change; the room's `connected` or `reconnected`
        // handler publishes what they ask for
        this.#settings.deafen = !this.#settings.deafen;
        if (fromMute) this.#settings.micOn = true;
        this.sound.playSound(this.#settings.deafen ? "deafen" : "undeafen");
        return;
      }

      await room.localParticipant.setMicrophoneEnabled(
        (this.#settings.micOn || !!fromMute) &&
          !room.localParticipant.isMicrophoneEnabled,
      );

      this.#settings.deafen = !this.#settings.deafen;
      if (fromMute) {
        this.#settings.micOn = room.localParticipant.isMicrophoneEnabled;
      }
      if (this.#settings.deafen) {
        this.sound.playSound("deafen");
      } else {
        this.sound.playSound("undeafen");
      }
    } catch (e) {
      this.onErr(e);
    }
  }

  async toggleMute() {
    if (this.#settings.deafen) {
      this.toggleDeafen(true);
      return;
    }
    try {
      const room = this.room();
      if (!room) throw "invalid state";

      if (!this.#canPublish()) {
        // as in toggleDeafen: the settings change, the handlers apply them
        this.#settings.micOn = !this.#settings.micOn;
        this.sound.playSound(this.#settings.micOn ? "unmute" : "mute");
        return;
      }

      await room.localParticipant.setMicrophoneEnabled(
        !room.localParticipant.isMicrophoneEnabled,
      );

      this.#settings.micOn = room.localParticipant.isMicrophoneEnabled;

      if (this.#settings.micOn) {
        this.sound.playSound("unmute");
      } else {
        this.sound.playSound("mute");
      }
    } catch (e) {
      this.onErr(e);
    }
  }

  /**
   * Turn the camera on or off; failures are returned, not shown in a modal
   */
  async toggleCamera(): Promise<ToggleCameraResult> {
    const room = this.room();
    if (!room) return { success: false, error: "not_connected" };

    try {
      await room.localParticipant.setCameraEnabled(
        !room.localParticipant.isCameraEnabled,
      );
    } catch (e) {
      this.#setVideo(room.localParticipant.isCameraEnabled);
      const name = (e as Error | undefined)?.name;
      if (name === "NotAllowedError")
        return { success: false, error: "permission_denied" };
      if (name === "NotFoundError")
        return { success: false, error: "no_device" };
      return { success: false, error: "unknown" };
    }

    this.#setVideo(room.localParticipant.isCameraEnabled);
    return { success: true };
  }

  /**
   * Get the enabled screen share qualities. "low" will always be enabled.
   * Each screen share quality is checked against the limit if the limit is available on the client.
   *
   * TODO: Translate the fullNames here, I can't figure out how to do it.
   *
   * @param name The name of the screen share quality to get
   * @returns A partial record of ScreenShareQualityName to ScreenShareQuality. Will always contain "low" quality.
   */
  getEnabledScreenShareQualities(): Partial<
    Record<ScreenShareQualityName, ScreenShareQuality>
  > {
    const [width, height] = this.limits().video_resolution;
    return buildScreenShareQualities(
      [width, height],
      this.#settings.screenShareFrameRate,
    );
  }

  async toggleScreenshare() {
    const room = this.room();
    if (!room) throw "invalid state";

    if (this.screenshare()) {
      await room.localParticipant.setScreenShareEnabled(false);

      this.#setScreenshare(room.localParticipant.isScreenShareEnabled);
      this.#setActiveScreenShareQuality();

      this.sound.playSound("streamEnd");
    } else {
      // Exit fullscreen before starting a screen share (screen picker cannot show in fullscreen)
      if (document.fullscreenElement) document.exitFullscreen();
      const qualities = this.getEnabledScreenShareQualities();
      let screenPickerQualityName: ScreenShareQualityName | undefined;
      let screenPickerAudio: boolean | undefined;

      // Register the modal on screen picker handler if it exists
      if (window.native && window.native.onceScreenPicker) {
        window.native.onceScreenPicker((sources) => {
          this.openModal({
            type: "screen_share_picker",
            onCancel: () => {
              window.native.screenPickerCallback(-1, false);
            },
            callback: (
              idx: number,
              qualityName: ScreenShareQualityName,
              audio: boolean,
            ) => {
              window.native.screenPickerCallback(idx, audio);
              screenPickerQualityName = qualityName;
              screenPickerAudio = audio;
            },
            sources: sources,
            qualities: Object.keys(qualities).map((k) => {
              const v = qualities[k as ScreenShareQualityName]!;
              return { name: k, fullName: v.fullName };
            }),
          });
        });
      }

      try {
        const chosenQuality =
          this.getEnabledScreenShareQualities()[
            this.#settings.screenShareQuality || "low"
          ];
        const localTrack = await room.localParticipant.setScreenShareEnabled(
          true,
          {
            resolution: chosenQuality?.resolution,
            audio: {
              autoGainControl: false,
              echoCancellation: false,
              noiseSuppression: false,
              voiceIsolation: false,
              restrictOwnAudio: true,
            },
          },
          { screenShareEncoding: chosenQuality?.encoding },
        );

        const screenAudioTrack = room.localParticipant.getTrackPublication(
          Track.Source.ScreenShareAudio,
        );

        this.#setScreenshare(room.localParticipant.isScreenShareEnabled);

        if (localTrack) {
          // This event is only fired if the screen share is ended by closing the window being streamed.
          // This catches the ending and disables screen sharing on our side. If this weren't here,
          // livekit would still share stream audio after closing the window being streamed.
          localTrack.on("ended", () => {
            this.toggleScreenshare();
            const oldAudioTrack = room.localParticipant.getTrackPublication(
              Track.Source.ScreenShareAudio,
            );
            if (oldAudioTrack && oldAudioTrack.track) {
              room.localParticipant.unpublishTrack(oldAudioTrack.track);
            }
          });

          const callback = async (
            qualityName: ScreenShareQualityName,
            audio: boolean,
          ) => {
            // the frame rate may have changed in the settings modal
            const current = this.getEnabledScreenShareQualities();
            const quality = current[qualityName] || current.low!;

            if (localTrack.videoTrack) {
              try {
                // first, so that audio the user turned off cannot stay
                // published because the quality was refused
                if (!audio && screenAudioTrack?.track) {
                  await room.localParticipant.unpublishTrack(
                    screenAudioTrack.track,
                  );
                }
                await this.#applyQuality(localTrack, quality);
              } catch (e) {
                // e.g. the capture refused 4K at 60 fps: go on sharing at
                // the quality the share started with
                if (chosenQuality && chosenQuality.name !== quality.name) {
                  await this.#applyQuality(localTrack, chosenQuality).catch(
                    () => {},
                  );
                }
                if (chosenQuality && this.screenshare()) {
                  this.#setActiveScreenShareQuality(chosenQuality.name);
                }
                this.onErr(e);
              }
              this.sound.playSound("streamStart");
            }
          };

          if (screenPickerQualityName) {
            callback(
              screenPickerQualityName || "low",
              screenPickerAudio || false,
            );
          } else if (this.#settings.screenShareQualityAsk) {
            if (Object.keys(qualities).length > 1) {
              localTrack.pauseUpstream();
              screenAudioTrack?.pauseUpstream();
              this.openModal({
                onCancel: async () => {
                  await room.localParticipant.setScreenShareEnabled(false);
                  this.#setScreenshare(
                    room.localParticipant.isScreenShareEnabled,
                  );
                  this.#setActiveScreenShareQuality();
                },
                type: "screen_share_settings",
                trackReference: {
                  participant: room.localParticipant,
                  publication: localTrack,
                  source: Track.Source.ScreenShare,
                },
                qualities: Object.keys(qualities).map((k) => {
                  const v = qualities[k as ScreenShareQualityName]!;
                  return { name: k, fullName: v.fullName };
                }),
                audio: !!screenAudioTrack,
                callback: async (qualityName, audio) => {
                  callback(qualityName, audio);
                  localTrack.resumeUpstream();
                  if (audio) {
                    screenAudioTrack?.resumeUpstream();
                  }
                },
              });
            } else {
              callback(
                this.#settings.screenShareQuality || "low",
                this.#settings.screenShareAudio,
              );
            }
          } else {
            // "Don't ask me again" without a desktop picker
            callback(
              this.#settings.screenShareQuality || "low",
              this.#settings.screenShareAudio,
            );
          }
        }
      } catch (e) {
        this.onErr(e);
      }
    }
  }

  /**
   * Apply a quality's capture constraints and encoding to a screen share
   */
  async #applyQuality(
    pub: LocalTrackPublication,
    quality: ScreenShareQuality,
  ): Promise<void> {
    const track = pub.videoTrack;
    // livekit recomputes the sender's encodings only when the capture size
    // changes: let a frame-rate-only change recompute them too
    if (track) track.lastEncodedDimensions = undefined;
    await track?.applyScreenShareConstraints(
      {
        resolution: {
          width: quality.resolution.width,
          height: quality.resolution.height,
          frameRate: quality.resolution.frameRate,
        },
        contentHint: quality.contentHint,
      },
      quality.encoding,
    );
    // livekit skips paused layers: the full-size one gets the encoding anyway
    if (track) await applyScreenShareEncoding(track, quality.encoding);
    // the share may have stopped while the constraints were applied
    if (this.screenshare()) this.#setActiveScreenShareQuality(quality.name);
  }

  /**
   * Change the quality of the screen share in progress without restarting it
   * @param name Quality to switch to
   * @param frameRate Frame rate of the motion qualities, stored for later
   * shares; the saved one is used when not given
   * @returns false when not sharing, when the server's limit does not offer
   * the quality or when the track refused the constraints
   */
  async changeScreenShareQuality(
    name: ScreenShareQualityName,
    frameRate?: ScreenShareFrameRate,
  ): Promise<boolean> {
    const pub = this.room()?.localParticipant.getTrackPublication(
      Track.Source.ScreenShare,
    );
    if (!this.screenshare() || !pub?.videoTrack) return false;

    const [width, height] = this.limits().video_resolution;
    const quality = buildScreenShareQualities(
      [width, height],
      frameRate ?? this.#settings.screenShareFrameRate,
    )[name];
    if (!quality) return false;

    if (frameRate) this.#settings.screenShareFrameRate = frameRate;

    try {
      await this.#applyQuality(pub, quality);
    } catch {
      return false;
    }

    return true;
  }

  resetLayout() {
    this.#setLayout();
  }

  toggleLayout(type: VoiceLayout) {
    this.#setLayout((l) => (l === type ? undefined : type));
  }

  trackId(t: TrackReferenceOrPlaceholder) {
    return `${t.source}_${t.participant.sid}`;
  }

  toggleFocus(t?: TrackReferenceOrPlaceholder) {
    const id = t ? this.trackId(t) : undefined;
    this.#setFocus(
      this.focusId() === id || this.vidTracks().length < 2 ? undefined : id,
    );
  }

  isFocus(t: TrackReferenceOrPlaceholder) {
    return this.trackId(t) === this.focusId();
  }

  focusTrack() {
    const id = this.focusId();
    return id
      ? this.vidTracks().find((t) => this.trackId(t) === id)
      : undefined;
  }

  toggleShowBar() {
    this.#setShowBar((s) => !s);
  }

  getConnectedUser(userId: string) {
    return this.room()?.getParticipantByIdentity(userId);
  }

  showCard(channel: Channel) {
    return (
      channel.isVoice &&
      (this.channel()?.id === channel.id ||
        channel.type === "TextChannel" ||
        !!channel.voiceParticipants.size)
    );
  }

  getMicrophoneTrack(): LocalTrackPublication | undefined {
    const track = this.room()?.localParticipant.getTrackPublication(
      Track.Source.Microphone,
    );
    return track;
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

  private onErr(e: unknown) {
    if ((e as Error).name !== "NotAllowedError")
      this.openModal({ type: "error2", error: e });
  }
}

const voiceContext = createContext<Voice>(null as unknown as Voice);

/**
 * Mount global voice context and room audio manager
 */
export function VoiceContext(props: { children: JSX.Element }) {
  const state = useState();
  const modals = useModals();
  const sound = useSound();
  const device = useDevice();
  const voice = new Voice(state.voice, modals, sound, device);

  return (
    <voiceContext.Provider value={voice}>
      <RoomContext.Provider value={voice.room}>
        <VoiceCallCardContext>{props.children}</VoiceCallCardContext>
        <InRoom>
          <RoomAudioManager />
        </InRoom>
      </RoomContext.Provider>
    </voiceContext.Provider>
  );
}

export const useVoice = () => useContext(voiceContext);
