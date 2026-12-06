import { setupConnectionQualityIndicator } from "@livekit/components-core";
import type { Participant } from "livekit-client";
import { createMemo } from "solid-js";
import { useEnsureParticipant } from "../context";
import { useObservableState } from "./internal";

export function useConnectionQualityIndicator(participant?: Participant) {
  const p = useEnsureParticipant(participant);
  const { connectionQualityObserver } = createMemo(() =>
    setupConnectionQualityIndicator(p),
  )();
  return useObservableState(connectionQualityObserver, p.connectionQuality);
}
