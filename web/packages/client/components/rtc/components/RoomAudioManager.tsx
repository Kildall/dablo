import { createEffect, createMemo, onCleanup } from "solid-js";
import { AudioTrack, useTracks } from "solid-livekit-components";

import { getTrackReferenceId, isLocal } from "@livekit/components-core";
import { Key } from "@solid-primitives/keyed";
import { RemoteTrackPublication, Track } from "livekit-client";

import { useState } from "@revolt/state";

import { useVoice } from "../state";

export function RoomAudioManager() {
  const voice = useVoice();
  const state = useState();

  const tracks = useTracks(
    [
      Track.Source.Microphone,
      Track.Source.ScreenShareAudio,
      Track.Source.Unknown,
    ],
    {
      updateOnlyOn: [],
      onlySubscribed: false,
    },
  );

  const filteredTracks = createMemo(() =>
    tracks().filter(
      (track) =>
        !isLocal(track.participant) &&
        track.publication.kind === Track.Kind.Audio,
    ),
  );

  const subscribedSids = new Set<string>();

  createEffect(() => {
    const tracks = filteredTracks();
    for (const track of tracks) {
      const sid = track.publication.trackSid;
      if (sid && !subscribedSids.has(sid)) {
        (track.publication as RemoteTrackPublication).setSubscribed(true);
        subscribedSids.add(sid);
      }
    }
  });

  onCleanup(() => subscribedSids.clear());

  return (
    <div style={{ display: "none" }}>
      <Key each={filteredTracks()} by={(item) => getTrackReferenceId(item)}>
        {(track) => {
          const isScreenShare =
            track().publication.source === Track.Source.ScreenShareAudio;
          const userId = track().participant.identity;

          if (isScreenShare) {
            const ssVolume = () =>
              state.voice.outputVolume *
              state.voice.getScreenShareVolume(userId);
            const ssMuted = () =>
              voice.deafen() || state.voice.getScreenShareMuted(userId);
            return (
              <AudioTrack
                trackRef={track()}
                volume={ssMuted() ? 0 : ssVolume()}
                muted={false}
                enableBoosting
              />
            );
          }

          return (
            <AudioTrack
              trackRef={track()}
              volume={
                state.voice.outputVolume * state.voice.getUserVolume(userId)
              }
              muted={state.voice.getUserMuted(userId) || voice.deafen()}
              enableBoosting
            />
          );
        }}
      </Key>
    </div>
  );
}
