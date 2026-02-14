import {
  type JSX,
  splitProps,
  createSignal,
  onCleanup,
  Switch,
  Match,
} from "solid-js";
import { styled } from "styled-system/jsx";

/**
 * Props for SplitPanel component
 */
export interface SplitPanelProps {
  /** Content for the top panel */
  top: JSX.Element;
  /** Content for the bottom panel */
  bottom: JSX.Element;
  /** Whether the top panel is visible */
  topVisible: boolean;
  /** Whether the bottom panel is visible */
  bottomVisible: boolean;
  /** Split ratio (0-1, where 0.5 is 50/50) */
  ratio: number;
  /** Callback when ratio changes */
  onRatioChange: (ratio: number) => void;
  /** Minimum height for top panel in pixels */
  minTopPx?: number;
  /** Minimum height for bottom panel in pixels */
  minBottomPx?: number;
}

const Container = styled("div", {
  base: {
    display: "flex",
    flexDirection: "column",
    height: "100%",
    minHeight: 0,
  },
});

const Panel = styled("div", {
  base: {
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    minHeight: 0,
  },
});

const Divider = styled("div", {
  base: {
    height: "6px",
    width: "100%",
    cursor: "row-resize",
    backgroundColor: "var(--md-sys-color-outline-variant)",
    transition: "background-color 0.2s ease",
    flexShrink: 0,
    "&:hover": {
      backgroundColor: "var(--md-sys-color-outline)",
    },
    "&:active, &[data-dragging='true']": {
      backgroundColor: "var(--md-sys-color-primary)",
    },
    "&:focus-visible": {
      outline: "2px solid var(--md-sys-color-primary)",
      outlineOffset: "-2px",
    },
  },
});

/**
 * SplitPanel - A vertical split layout with draggable divider
 */
export function SplitPanel(props: SplitPanelProps) {
  const [local] = splitProps(props, [
    "top",
    "bottom",
    "topVisible",
    "bottomVisible",
    "ratio",
    "onRatioChange",
    "minTopPx",
    "minBottomPx",
  ]);

  const minTopPx = () => local.minTopPx ?? 120;
  const minBottomPx = () => local.minBottomPx ?? 120;

  const [isDragging, setIsDragging] = createSignal(false);
  const [dragRatio, setDragRatio] = createSignal(local.ratio);

  let containerRef: HTMLDivElement | undefined;

  const currentRatio = () => (isDragging() ? dragRatio() : local.ratio);

  const handleMouseDown = (e: MouseEvent) => {
    e.preventDefault();
    if (!containerRef) return;

    const containerRect = containerRef.getBoundingClientRect();
    const containerTop = containerRect.top;
    const containerHeight = containerRect.height;

    setIsDragging(true);
    setDragRatio(local.ratio);

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const relativeY = moveEvent.clientY - containerTop;
      let newRatio = relativeY / containerHeight;

      // Clamp by minimum sizes
      const minTopRatio = minTopPx() / containerHeight;
      const maxTopRatio = 1 - minBottomPx() / containerHeight;
      newRatio = Math.max(minTopRatio, Math.min(maxTopRatio, newRatio));

      setDragRatio(newRatio);
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      local.onRatioChange(dragRatio());
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);

    onCleanup(() => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    });
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      if (!containerRef) return;

      const containerHeight = containerRef.getBoundingClientRect().height;
      const delta = e.key === "ArrowUp" ? -0.05 : 0.05;
      let newRatio = local.ratio + delta;

      // Clamp by minimum sizes
      const minTopRatio = minTopPx() / containerHeight;
      const maxTopRatio = 1 - minBottomPx() / containerHeight;
      newRatio = Math.max(minTopRatio, Math.min(maxTopRatio, newRatio));

      local.onRatioChange(newRatio);
    }
  };

  return (
    <Container ref={containerRef}>
      <Switch>
        <Match when={local.topVisible && local.bottomVisible}>
          <Panel style={{ flex: currentRatio() }}>{local.top}</Panel>
          <Divider
            role="separator"
            aria-orientation="horizontal"
            tabindex="0"
            data-dragging={isDragging()}
            onMouseDown={handleMouseDown}
            onKeyDown={handleKeyDown}
          />
          <Panel style={{ flex: 1 - currentRatio() }}>{local.bottom}</Panel>
        </Match>
        <Match when={local.topVisible}>
          <Panel style={{ flex: 1 }}>{local.top}</Panel>
        </Match>
        <Match when={local.bottomVisible}>
          <Panel style={{ flex: 1 }}>{local.bottom}</Panel>
        </Match>
      </Switch>
    </Container>
  );
}
