import { For, Match, Show, Switch, createMemo, createSignal } from "solid-js";
import { Motion } from "solid-motionone";

import { Trans, useLingui } from "@lingui-solid/solid/macro";
import { css } from "styled-system/css";

import MdCheck from "@material-design-icons/svg/outlined/check.svg?component-solid";

import { useClient } from "@revolt/client";
import { CONFIGURATION } from "@revolt/common";
import { Text, iconSize, showToast } from "@revolt/ui";

import { ContextMenuItem } from "./ContextMenu";

/**
 * SubMenu listing servers where the current user can create invites,
 * with a search filter. Clicking a server entry sends an invite link
 * to the target user via DM.
 */
export function InviteToServerSubMenu(props: { userId: string }) {
  const client = useClient();
  const { t } = useLingui();

  const [search, setSearch] = createSignal("");
  const [sendingServer, setSendingServer] = createSignal<string | null>(null);
  const [sentServers, setSentServers] = createSignal<Set<string>>(new Set());

  /**
   * All servers where the current user has InviteOthers on at least one channel
   */
  const eligibleServers = createMemo(() =>
    [...client().servers.values()].filter((server) =>
      server.channels.some((channel) => channel.havePermission("InviteOthers")),
    ),
  );

  /**
   * Alphabetically sorted + search-filtered servers, capped at 10
   */
  const filteredServers = createMemo(() => {
    const query = search().toLowerCase().trim();
    const sorted = [...eligibleServers()].sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    const filtered = query
      ? sorted.filter((s) => s.name.toLowerCase().includes(query))
      : sorted;
    return filtered.slice(0, 10);
  });

  /**
   * Build the invite URL from a raw invite code
   */
  function buildInviteUrl(code: string): string {
    return CONFIGURATION.IS_STOAT
      ? `https://stt.gg/${code}`
      : `${window.location.protocol}//${window.location.host}/invite/${code}`;
  }

  /**
   * Handle clicking a server: create invite → open DM → send message
   */
  async function sendInvite(serverId: string) {
    if (sentServers().has(serverId) || sendingServer() !== null) return;
    setSendingServer(serverId);

    try {
      const server = client().servers.get(serverId);
      if (!server) return;

      // Find first channel in this server with InviteOthers permission
      const channel = server.orderedChannels
        .flatMap((cat) => cat.channels)
        .find((ch) => ch.havePermission("InviteOthers"));

      if (!channel) {
        showToast(
          t`Could not find an invitable channel in ${server.name}`,
          "error",
        );
        return;
      }

      // Step 1: Create invite
      let inviteCode: string;
      try {
        const invite = await channel.createInvite();
        inviteCode = invite._id;
      } catch {
        showToast(t`Failed to create invite for ${server.name}`, "error");
        return;
      }

      // Step 2: Open DM with target user
      const user = client().users.get(props.userId);
      if (!user) {
        showToast(t`Could not find user`, "error");
        return;
      }

      let dmChannel: Awaited<ReturnType<typeof user.openDM>>;
      try {
        dmChannel = await user.openDM();
      } catch {
        showToast(t`Failed to open DM with ${user.displayName}`, "error");
        return;
      }

      // Step 3: Send invite link
      try {
        await dmChannel.sendMessage(buildInviteUrl(inviteCode));
      } catch {
        showToast(t`Failed to send invite message`, "error");
        return;
      }

      // Mark as sent
      setSentServers((prev) => new Set([...prev, serverId]));
    } finally {
      setSendingServer(null);
    }
  }

  const showSearch = () => eligibleServers().length > 5;

  return (
    // Stop click propagation so the FloatingManager's document-level click
    // listener doesn't dismiss the parent context menu when we click items.
    // (The ContextMenu base only stops mousedown, not click.)
    <div onClick={(e) => e.stopPropagation()}>
      <Show when={showSearch()}>
        <input
          ref={(el) => setTimeout(() => el?.focus(), 0)}
          type="search"
          placeholder={t`Search servers`}
          aria-label={t`Search servers to invite to`}
          value={search()}
          onInput={(e) => setSearch(e.currentTarget.value)}
          class={css({
            margin: "0 var(--gap-md) var(--gap-sm)",
            padding: "var(--gap-sm) var(--gap-md)",
            background: "var(--md-sys-color-surface-variant)",
            color: "var(--md-sys-color-on-surface-variant)",
            border: "none",
            borderRadius: "var(--borderRadius-xs)",
            outline: "none",
            width: "calc(100% - calc(var(--gap-md) * 2))",
            boxSizing: "border-box",
            fontSize: "0.875rem",
          })}
        />
      </Show>
      <For
        each={filteredServers()}
        fallback={
          <ContextMenuItem _titleCase={false} aria-disabled="true">
            <Text>
              <Trans>No servers found</Trans>
            </Text>
          </ContextMenuItem>
        }
      >
        {(server) => {
          const isSent = () => sentServers().has(server.id);
          const isSending = () => sendingServer() === server.id;
          const isDisabled = () => isSent() || sendingServer() !== null;

          return (
            <ContextMenuItem
              button
              _titleCase={false}
              aria-label={t`Invite to ${server.name}`}
              aria-disabled={isDisabled() || undefined}
              onClick={() => sendInvite(server.id)}
              class={css({
                "& span": {
                  minWidth: 0,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                },
              })}
              style={isSent() ? { opacity: "0.7" } : undefined}
            >
              {server.iconURL && (
                <img
                  src={server.iconURL}
                  alt=""
                  aria-hidden="true"
                  style={{
                    width: "20px",
                    height: "20px",
                    "border-radius": "var(--borderRadius-xs)",
                    "object-fit": "cover",
                    "flex-shrink": "0",
                  }}
                />
              )}
              <span>{server.name}</span>
              <Switch>
                <Match when={isSent()}>
                  <Motion
                    initial={{ opacity: 0, scale: 0.5 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{
                      duration: 0.2,
                      easing: [0.05, 0.7, 0.1, 1.0],
                    }}
                    style={{
                      display: "inline-flex",
                      "flex-shrink": "0",
                    }}
                  >
                    <MdCheck
                      {...iconSize(20)}
                      style={{ fill: "var(--md-sys-color-primary)" }}
                    />
                  </Motion>
                </Match>
                <Match when={isSending()}>
                  <Motion
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.15 }}
                    style={{
                      display: "inline-flex",
                      "flex-shrink": "0",
                    }}
                  >
                    <mdui-circular-progress
                      style={{
                        width: "16px",
                        height: "16px",
                        "--mdui-color-primary": "var(--md-sys-color-primary)",
                      }}
                    />
                  </Motion>
                </Match>
                <Match when={!isDisabled()}>
                  <span
                    style={{
                      color: "var(--md-sys-color-primary)",
                      "font-size": "0.75rem",
                      "flex-grow": "0",
                      "flex-shrink": "0",
                    }}
                  >
                    <Trans>Invite</Trans>
                  </span>
                </Match>
              </Switch>
            </ContextMenuItem>
          );
        }}
      </For>
    </div>
  );
}
