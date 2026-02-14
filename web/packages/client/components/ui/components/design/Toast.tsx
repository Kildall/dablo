import { For, onCleanup } from "solid-js";
import { createStore, produce } from "solid-js/store";
import { Portal } from "solid-js/web";
import { Motion, Presence } from "solid-motionone";

import { styled } from "styled-system/jsx";

import { typography } from "./Text";

interface Toast {
  id: number;
  message: string;
  type: "info" | "error";
}

let nextId = 0;
const [toasts, setToasts] = createStore<Toast[]>([]);
const timers = new Map<number, ReturnType<typeof setTimeout>>();

function removeToast(id: number) {
  const timer = timers.get(id);
  if (timer) {
    clearTimeout(timer);
    timers.delete(id);
  }
  setToasts(
    produce((list) => {
      const idx = list.findIndex((t) => t.id === id);
      if (idx !== -1) list.splice(idx, 1);
    }),
  );
}

export function showToast(message: string, type: "info" | "error" = "info") {
  const id = nextId++;
  setToasts(
    produce((list) => {
      list.push({ id, message, type });
    }),
  );
  const timer = setTimeout(() => removeToast(id), 5000);
  timers.set(id, timer);
}

export function ToastContainer() {
  onCleanup(() => {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
  });

  return (
    <Portal mount={document.getElementById("floating")!}>
      <Container>
        <Presence>
          <For each={toasts}>
            {(toast) => (
              <Motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                transition={{ duration: 0.2, easing: [0.05, 0.7, 0.1, 1.0] }}
              >
                <ToastItem variant={toast.type}>{toast.message}</ToastItem>
              </Motion.div>
            )}
          </For>
        </Presence>
      </Container>
    </Portal>
  );
}

const Container = styled("div", {
  base: {
    position: "fixed",
    bottom: "80px",
    left: "50%",
    transform: "translateX(-50%)",
    zIndex: 200,
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    alignItems: "center",
    pointerEvents: "none",
  },
});

const ToastItem = styled("div", {
  base: {
    ...typography.raw(),
    padding: "12px 16px",
    maxWidth: "400px",
    borderRadius: "4px",
    pointerEvents: "auto",
    color: "var(--md-sys-color-inverse-on-surface)",
    background: "var(--md-sys-color-inverse-surface)",
  },
  variants: {
    variant: {
      info: {},
      error: {
        background: "var(--md-sys-color-error)",
        color: "var(--md-sys-color-on-error)",
      },
    },
  },
  defaultVariants: {
    variant: "info",
  },
});
