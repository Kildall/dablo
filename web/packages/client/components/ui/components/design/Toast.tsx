import { For, Show, onCleanup } from "solid-js";
import { createStore, produce } from "solid-js/store";
import { Portal } from "solid-js/web";
import { Motion, Presence } from "solid-motionone";

import { css } from "styled-system/css";
import { styled } from "styled-system/jsx";

import { typography } from "./Text";

export interface ToastAction {
  label: string;
  onClick: () => void;
  variant?: "default" | "primary" | "destructive";
}

interface ToastBase {
  id: number;
  message: string;
}

interface InfoErrorToast extends ToastBase {
  type: "info" | "error";
}

interface ActionToast extends ToastBase {
  type: "action";
  icon?: string;
  actions?: ToastAction[];
}

type Toast = InfoErrorToast | ActionToast;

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

export function showActionToast(options: {
  message: string;
  icon?: string;
  actions: ToastAction[];
  duration?: number;
}): void {
  const id = nextId++;
  setToasts(
    produce((list) => {
      list.push({
        id,
        message: options.message,
        type: "action",
        icon: options.icon,
        actions: options.actions,
      });
    }),
  );
  const duration = options.duration ?? 10000;
  const timer = setTimeout(() => removeToast(id), duration);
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
                <Show
                  when={toast.type === "action"}
                  fallback={
                    <ToastItem variant={toast.type as "info" | "error"}>
                      {toast.message}
                    </ToastItem>
                  }
                >
                  <ActionToastItem role="alert">
                    <ActionToastBody>
                      <Show when={(toast as ActionToast).icon}>
                        <ToastAvatar
                          src={(toast as ActionToast).icon}
                          alt=""
                          aria-hidden="true"
                        />
                      </Show>
                      <ToastMessage>{toast.message}</ToastMessage>
                    </ActionToastBody>
                    <Show when={(toast as ActionToast).actions?.length}>
                      <ActionRow>
                        <For each={(toast as ActionToast).actions}>
                          {(action) => (
                            <ActionButton
                              actionVariant={action.variant ?? "default"}
                              onClick={() => {
                                action.onClick();
                                removeToast(toast.id);
                              }}
                            >
                              {action.label}
                            </ActionButton>
                          )}
                        </For>
                      </ActionRow>
                    </Show>
                  </ActionToastItem>
                </Show>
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

const ActionToastItem = styled("div", {
  base: {
    ...typography.raw(),
    padding: "12px 16px",
    maxWidth: "400px",
    borderRadius: "4px",
    pointerEvents: "auto",
    color: "var(--md-sys-color-inverse-on-surface)",
    background: "var(--md-sys-color-inverse-surface)",
    display: "flex",
    flexDirection: "column",
    gap: "8px",
  },
});

const ActionToastBody = styled("div", {
  base: {
    display: "flex",
    flexDirection: "row",
    alignItems: "center",
    gap: "10px",
  },
});

const ToastAvatar = styled("img", {
  base: {
    width: "32px",
    height: "32px",
    borderRadius: "var(--borderRadius-circle, 50%)",
    objectFit: "cover",
    flexShrink: 0,
  },
});

const ToastMessage = styled("span", {
  base: {
    flex: 1,
  },
});

const ActionRow = styled("div", {
  base: {
    display: "flex",
    flexDirection: "row",
    gap: "8px",
    flexWrap: "wrap",
  },
});

const actionButtonBase = css.raw({
  ...typography.raw(),
  padding: "6px 12px",
  borderRadius: "var(--borderRadius-full, 9999px)",
  border: "none",
  cursor: "pointer",
  fontWeight: 500,
  fontFamily: "inherit",
  fontSize: "0.8125rem",
  transition: "opacity 0.15s",
  _hover: { opacity: 0.85 },
});

const ActionButton = styled("button", {
  base: {
    ...actionButtonBase,
  },
  variants: {
    actionVariant: {
      default: {
        background:
          "color-mix(in srgb, 20% var(--md-sys-color-inverse-on-surface), transparent)",
        color: "var(--md-sys-color-inverse-on-surface)",
      },
      primary: {
        background: "var(--md-sys-color-primary)",
        color: "var(--md-sys-color-on-primary)",
      },
      destructive: {
        background: "var(--md-sys-color-error)",
        color: "var(--md-sys-color-on-error)",
      },
    },
  },
  defaultVariants: {
    actionVariant: "default",
  },
});
