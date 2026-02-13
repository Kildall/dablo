import { setupConnectionQualityIndicator } from "@livekit/components-core";
import type { Participant } from "livekit-client";
import { createMemo } from "solid-js";
import { useObservableState } from "./internal";

export function useConnectionQualityIndicator(participant: Participant) {
  const { connectionQualityObserver } = createMemo(() =>
    setupConnectionQualityIndicator(participant),
  )();
  return useObservableState(connectionQualityObserver, participant.connectionQuality);
}
