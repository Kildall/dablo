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
        {(track) => (
          <AudioTrack
            trackRef={track()}
            volume={
              state.voice.outputVolume *
              state.voice.getUserVolume(track().participant.identity)
            }
            muted={
              state.voice.getUserMuted(track().participant.identity) ||
              voice.deafen()
            }
            enableBoosting
          />
        )}
      </Key>
    </div>
  );
}
