import { JSX, Show, createEffect, createSignal } from "solid-js";

import { useLingui } from "@lingui/solid/macro";
import { cva } from "styled-system/css";

import {
  MIN_BOTTOM_PX,
  MIN_TOP_PX,
  clampRatio,
  ratioFromPointer,
} from "@revolt/ui/components/features/voice/split/splitState";

/**
 * Two panes stacked vertically, with a divider to resize them
 *
 * Each pane's content is rendered exactly once: a hidden pane only gets
 * `display: none`, so hiding a pane or moving the divider never re-creates
 * what is inside the panes.
 */
export function SplitPanel(props: {
  top: JSX.Element;
  bottom: JSX.Element;
  topVisible: boolean;
  bottomVisible: boolean;
  /** Share of the height given to the top pane */
  ratio: number;
  onRatioChange: (ratio: number) => void;
  minTopPx?: number;
  minBottomPx?: number;
  topRef?: (el: HTMLDivElement) => void;
}) {
  const { t } = useLingui();

  // Ratio while the divider is being dragged
  const [dragRatio, setDragRatio] = createSignal<number>();

  let container!: HTMLDivElement;
  let pointerId: number | undefined;

  const minTopPx = () => props.minTopPx ?? MIN_TOP_PX;
  const minBottomPx = () => props.minBottomPx ?? MIN_BOTTOM_PX;
  const both = () => props.topVisible && props.bottomVisible;
  const ratio = () => dragRatio() ?? props.ratio;

  // A divider removed in the middle of a drag never sees its pointerup
  createEffect(() => {
    if (!both()) {
      pointerId = undefined;
      setDragRatio();
    }
  });

  function onPointerDown(e: PointerEvent & { currentTarget: HTMLDivElement }) {
    if (pointerId !== undefined || e.button !== 0) return;
    e.preventDefault();

    pointerId = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic events have no active pointer to capture
    }

    setDragRatio(props.ratio);
  }

  function onPointerMove(e: PointerEvent) {
    if (e.pointerId !== pointerId) return;

    setDragRatio(
      ratioFromPointer(
        e.clientY,
        container.getBoundingClientRect(),
        minTopPx(),
        minBottomPx(),
      ),
    );
  }

  function onPointerUp(e: PointerEvent) {
    if (e.pointerId !== pointerId) return;
    pointerId = undefined;

    const value = dragRatio();
    if (value !== undefined) props.onRatioChange(value);
    setDragRatio();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();

    props.onRatioChange(
      clampRatio(
        props.ratio + (e.key === "ArrowUp" ? -0.05 : 0.05),
        container.getBoundingClientRect().height,
        minTopPx(),
        minBottomPx(),
      ),
    );
  }

  return (
    <div ref={container} class={split()}>
      <div
        ref={(el) => props.topRef?.(el)}
        class={pane()}
        data-split-pane="top"
        style={{
          display: props.topVisible ? undefined : "none",
          "flex-grow": both() ? ratio() : 1,
          "min-height": both() ? `${minTopPx()}px` : undefined,
        }}
      >
        {props.top}
      </div>
      <Show when={both()}>
        <div
          class={divider()}
          role="separator"
          aria-orientation="horizontal"
          aria-label={t`Resize call and chat`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(ratio() * 100)}
          tabIndex={0}
          data-dragging={dragRatio() === undefined ? undefined : ""}
          on:pointerdown={onPointerDown}
          on:pointermove={onPointerMove}
          on:pointerup={onPointerUp}
          on:pointercancel={onPointerUp}
          onKeyDown={onKeyDown}
        />
      </Show>
      <div
        class={pane()}
        data-split-pane="bottom"
        style={{
          display: props.bottomVisible ? undefined : "none",
          "flex-grow": both() ? 1 - ratio() : 1,
          "min-height": both() ? `${minBottomPx()}px` : undefined,
        }}
      >
        {props.bottom}
      </div>
    </div>
  );
}

const split = cva({
  base: {
    flexGrow: 1,
    minHeight: 0,
    display: "flex",
    flexDirection: "column",
  },
});

const pane = cva({
  base: {
    flexBasis: 0,
    minHeight: 0,
    display: "flex",
    flexDirection: "column",
  },
});

const divider = cva({
  base: {
    flexShrink: 0,
    height: "12px",
    cursor: "row-resize",
    touchAction: "none",
    userSelect: "none",

    display: "flex",
    alignItems: "center",
    justifyContent: "center",

    "&::after": {
      content: '""',
      width: "48px",
      height: "4px",
      borderRadius: "var(--borderRadius-full)",
      background: "var(--md-sys-color-outline-variant)",
      transition: "background var(--transitions-fast)",
    },

    "&:hover::after": {
      background: "var(--md-sys-color-primary)",
    },

    "&[data-dragging]::after": {
      background: "var(--md-sys-color-primary)",
    },

    "&:focus-visible": {
      outline: "2px solid var(--md-sys-color-primary)",
      outlineOffset: "-2px",
    },
  },
});
