import { createMemo, createSignal, onMount } from "solid-js";
import { TrackLoop } from "solid-livekit-components";

import { createResizeObserver } from "@solid-primitives/resize-observer";
import { styled } from "styled-system/jsx";

import { useVoice } from "@revolt/rtc";

import { computeFitAllGrid } from "./fitAllGridLayout";
import { ParticipantTile } from "./ParticipantTile";

/**
 * Grid sizing the participant tiles so that every one of them fits the call
 * without scrolling, used while the call fills the split view's top pane
 */
export function FitAllGrid() {
  const voice = useVoice();
  const [size, setSize] = createSignal({ width: 0, height: 0 });

  let ref: HTMLDivElement | undefined;

  onMount(() =>
    createResizeObserver(ref, ({ width, height }) =>
      setSize({ width, height }),
    ),
  );

  const grid = createMemo(() =>
    computeFitAllGrid(size().width, size().height, voice.vidTracks().length),
  );

  return (
    <Fit
      ref={ref}
      style={{
        "grid-template-columns": `repeat(${grid()?.columns ?? 1}, var(--vc-tile-width))`,
        "--vc-tile-width": `${grid()?.tileWidth ?? 0}px`,
      }}
    >
      <TrackLoop tracks={() => voice.vidTracks()}>
        {() => (
          <ParticipantTile
            compact={grid()?.compact}
            hideOverlay={grid()?.hideOverlay}
          />
        )}
      </TrackLoop>
    </Fit>
  );
}

const Fit = styled("div", {
  base: {
    flexGrow: 1,
    minHeight: 0,
    overflow: "hidden",

    display: "grid",
    // keep in step with the gap computeFitAllGrid assumes
    gap: "8px",
    justifyContent: "center",
    alignContent: "center",
  },
});
