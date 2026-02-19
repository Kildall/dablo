import { Show, createEffect, createSignal, on, onCleanup } from "solid-js";
import type { User } from "stoat.js";

import { Trans, useLingui } from "@lingui-solid/solid/macro";
import { css } from "styled-system/css";

import {
  Avatar,
  CircularProgress,
  Column,
  Dialog,
  DialogProps,
  Row,
  UserStatus,
} from "@revolt/ui";

import { useModals } from "..";
import { Modals } from "../types";

/**
 * Add a new friend by username and tag
 */
export function AddFriendModal(
  props: DialogProps & Modals & { type: "add_friend" },
) {
  const { t } = useLingui();
  const { showError } = useModals();

  const [username, setUsername] = createSignal("");
  const [tag, setTag] = createSignal("");
  const [lookedUpUser, setLookedUpUser] = createSignal<User | undefined>();
  const [lookupLoading, setLookupLoading] = createSignal(false);
  const [lookupFailed, setLookupFailed] = createSignal(false);
  const [submitting, setSubmitting] = createSignal(false);

  let tagRef: HTMLInputElement | undefined;
  let usernameRef: HTMLInputElement | undefined;

  /**
   * Whether both fields are filled enough to trigger a lookup
   */
  const canLookup = () => username().trim().length > 0 && tag().length === 4;

  /**
   * Whether the send request button should be enabled
   */
  const canSend = () => !!lookedUpUser() && !submitting();

  /**
   * Debounced user lookup
   */
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let lookupRequestId = 0;

  createEffect(
    on([username, tag], () => {
      // Reset previous lookup state
      setLookedUpUser(undefined);
      setLookupFailed(false);
      setLookupLoading(false);

      if (debounceTimer) clearTimeout(debounceTimer);

      if (!canLookup()) return;

      setLookupLoading(true);

      debounceTimer = setTimeout(async () => {
        lookupRequestId += 1;
        const thisRequestId = lookupRequestId;

        try {
          const user = await props.client.users.lookupUser(
            username().trim(),
            tag(),
          );

          if (thisRequestId !== lookupRequestId) return;

          if (user) {
            setLookedUpUser(user);
            setLookupFailed(false);
          } else {
            setLookedUpUser(undefined);
            setLookupFailed(true);
          }
        } catch {
          if (thisRequestId !== lookupRequestId) return;
          setLookedUpUser(undefined);
          setLookupFailed(true);
        } finally {
          if (thisRequestId === lookupRequestId) {
            setLookupLoading(false);
          }
        }
      }, 300);
    }),
  );

  onCleanup(() => {
    if (debounceTimer) clearTimeout(debounceTimer);
  });

  /**
   * Handle paste in username field — split "username#1234" automatically
   */
  function handleUsernamePaste(e: ClipboardEvent) {
    const pasted = e.clipboardData?.getData("text") ?? "";
    const match = pasted.match(/^(.+)#(\d{4})$/);
    if (match) {
      e.preventDefault();
      setUsername(match[1]);
      setTag(match[2]);
      tagRef?.focus();
    }
  }

  /**
   * Handle keydown in username field — '#' advances to tag field
   */
  function handleUsernameKeyDown(
    e: KeyboardEvent & { currentTarget: HTMLInputElement },
  ) {
    if (e.key === "#") {
      e.preventDefault();
      tagRef?.focus();
    }
    if (e.key === "ArrowRight") {
      const el = e.currentTarget;
      if (el.selectionStart === el.value.length) {
        e.preventDefault();
        tagRef?.focus();
      }
    }
  }

  /**
   * Handle keydown in tag field — arrow left at start goes back to username
   */
  function handleTagKeyDown(
    e: KeyboardEvent & { currentTarget: HTMLInputElement },
  ) {
    if (e.key === "ArrowLeft") {
      const el = e.currentTarget;
      if (el.selectionStart === 0) {
        e.preventDefault();
        usernameRef?.focus();
      }
    }
    if (e.key === "Backspace" && tag().length === 0) {
      e.preventDefault();
      usernameRef?.focus();
    }
  }

  /**
   * Handle tag input — digits only, max 4 chars
   */
  function handleTagInput(
    e: InputEvent & { currentTarget: HTMLInputElement },
  ) {
    const filtered = e.currentTarget.value.replace(/\D/g, "").slice(0, 4);
    setTag(filtered);
    e.currentTarget.value = filtered;
  }

  /**
   * Submit friend request
   */
  async function onSubmit() {
    if (!canSend()) return;

    setSubmitting(true);
    try {
      await props.client.api.post(`/users/friend`, {
        username: `${username().trim()}#${tag()}`,
      });

      props.onClose();
    } catch (error) {
      showError(error);
    } finally {
      setSubmitting(false);
    }
  }

  function handleFormSubmit(e: Event) {
    e.preventDefault();
    onSubmit();
  }

  return (
    <Dialog
      show={props.show}
      onClose={props.onClose}
      title={<Trans>Add a new friend</Trans>}
      actions={[
        { text: <Trans>Cancel</Trans> },
        {
          text: <Trans>Send Request</Trans>,
          onClick: () => {
            onSubmit();
            return false;
          },
          isDisabled: !canSend(),
        },
      ]}
      isDisabled={submitting()}
    >
      <form onSubmit={handleFormSubmit}>
        <Column gap="md">
          <Row align gap="sm">
            <div class={css({ flex: 1 })}>
              <input
                ref={usernameRef}
                type="text"
                value={username()}
                aria-label={t`Username`}
                placeholder={t`Username`}
                onPaste={handleUsernamePaste}
                onKeyDown={handleUsernameKeyDown}
                onInput={(e) => setUsername(e.currentTarget.value)}
                class={css({
                  width: "100%",
                  padding: "10px 12px",
                  fontSize: "14px",
                  borderRadius: "var(--borderRadius-sm)",
                  border: "1px solid var(--md-sys-color-outline)",
                  background: "var(--md-sys-color-surface-container-highest)",
                  color: "var(--md-sys-color-on-surface)",
                  outline: "none",
                  _focus: {
                    borderColor: "var(--md-sys-color-primary)",
                  },
                })}
              />
            </div>
            <Row align gap="xs">
              <span
                class={css({
                  fontSize: "16px",
                  fontWeight: 600,
                  color: "var(--md-sys-color-on-surface-variant)",
                  userSelect: "none",
                })}
              >
                #
              </span>
              <div class={css({ width: "72px" })}>
                <input
                  ref={tagRef}
                  type="text"
                  inputMode="numeric"
                  value={tag()}
                  maxLength={4}
                  aria-label={t`Tag`}
                  placeholder={t`0000`}
                  onKeyDown={handleTagKeyDown}
                  onInput={handleTagInput}
                  class={css({
                    width: "100%",
                    padding: "10px 12px",
                    fontSize: "14px",
                    borderRadius: "var(--borderRadius-sm)",
                    border: "1px solid var(--md-sys-color-outline)",
                    background:
                      "var(--md-sys-color-surface-container-highest)",
                    color: "var(--md-sys-color-on-surface)",
                    outline: "none",
                    textAlign: "center",
                    letterSpacing: "2px",
                    _focus: {
                      borderColor: "var(--md-sys-color-primary)",
                    },
                  })}
                />
              </div>
            </Row>
          </Row>

          {/* User Preview */}
          <Show when={canLookup()}>
            <div
              class={css({
                padding: "12px",
                borderRadius: "var(--borderRadius-sm)",
                background: "var(--md-sys-color-surface-container)",
                minHeight: "56px",
                display: "flex",
                alignItems: "center",
              })}
            >
              <Show
                when={!lookupLoading()}
                fallback={
                  <Row align gap="sm" class={css({ width: "100%", justifyContent: "center" })}>
                    <CircularProgress />
                  </Row>
                }
              >
                <Show
                  when={lookedUpUser()}
                  keyed
                  fallback={
                    <Show when={lookupFailed()}>
                      <span
                        class={css({
                          color: "var(--md-sys-color-error)",
                          width: "100%",
                          textAlign: "center",
                        })}
                      >
                        <Trans>User not found</Trans>
                      </span>
                    </Show>
                  }
                >
                  {(user) => (
                    <Row align gap="md" class={css({ width: "100%" })}>
                      <Avatar
                        src={user.animatedAvatarURL}
                        fallback={user.displayName}
                        size={40}
                        holepunch="bottom-right"
                        overlay={<UserStatus.Graphic status={user.presence} />}
                      />
                      <Column gap="none">
                        <span
                          class={css({
                            fontWeight: 600,
                            fontSize: "14px",
                          })}
                        >
                          {user.displayName}
                        </span>
                        <span
                          class={css({
                            fontSize: "12px",
                            color: "var(--md-sys-color-on-surface-variant)",
                          })}
                        >
                          {user.username}#{user.discriminator}
                          <span class={css({ margin: "0 4px" })}>&middot;</span>
                          {user.online ? <Trans>Online</Trans> : <Trans>Offline</Trans>}
                        </span>
                      </Column>
                    </Row>
                  )}
                </Show>
              </Show>
            </div>
          </Show>
        </Column>
      </form>
    </Dialog>
  );
}
