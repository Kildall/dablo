import { For, Show, createMemo, createSignal } from "solid-js";

import { Trans, useLingui } from "@lingui/solid/macro";
import type { User } from "@stoat/lib";
import { css } from "styled-system/css";

import { useClient } from "@revolt/client";
import { useInstance } from "@revolt/instance";
import { getInviteLink } from "@revolt/modal/modals/CreateInvite";
import { Symbol, Text, useSnackbar } from "@revolt/ui";

import { ContextMenuItem } from "./ContextMenu";
import { filterInviteTargets } from "./inviteToServer";

/**
 * SubMenu listing servers where the current user can create invites,
 * with a search filter. Clicking a server entry sends an invite link
 * to the target user via DM.
 */
export function InviteToServerSubMenu(props: { user: User }) {
  const client = useClient();
  const instance = useInstance();
  const snackbar = useSnackbar();
  const { t } = useLingui();

  const [search, setSearch] = createSignal("");
  const [sendingServer, setSendingServer] = createSignal<string | null>(null);
  const [sentServers, setSentServers] = createSignal<Set<string>>(new Set());

  const fail = (message: string) => snackbar.show({ message, closeable: true });

  /** Servers where the current user has InviteOthers on some channel */
  const eligibleServers = createMemo(() =>
    [...client().servers.values()].filter((server) =>
      server.channels.some((channel) => channel.havePermission("InviteOthers")),
    ),
  );

  const filteredServers = createMemo(() =>
    filterInviteTargets(eligibleServers(), search()),
  );

  /** create invite -> open DM -> send the link */
  async function sendInvite(serverId: string) {
    if (sentServers().has(serverId) || sendingServer() !== null) return;
    setSendingServer(serverId);

    try {
      const server = client().servers.get(serverId);
      if (!server) return;

      const channel = server.orderedChannels
        .flatMap((cat) => cat.channels)
        .find((ch) => ch.havePermission("InviteOthers"));

      if (!channel) {
        fail(t`Could not find an invitable channel in ${server.name}`);
        return;
      }

      let inviteCode: string;
      try {
        inviteCode = (await channel.createInvite())._id;
      } catch {
        fail(t`Failed to create invite for ${server.name}`);
        return;
      }

      let dmChannel: Awaited<ReturnType<User["openDM"]>>;
      try {
        dmChannel = await props.user.openDM();
      } catch {
        fail(t`Failed to open DM with ${props.user.displayName}`);
        return;
      }

      try {
        await dmChannel.sendMessage(getInviteLink(inviteCode, instance));
      } catch {
        fail(t`Failed to send invite message`);
        return;
      }

      setSentServers((prev) => new Set([...prev, serverId]));
    } catch {
      // anything unexpected must still reach the user
      fail(t`Failed to send invite message`);
    } finally {
      setSendingServer(null);
    }
  }

  const showSearch = () => eligibleServers().length > 5;

  return (
    // FloatingManager dismisses the menu from a native document-level click
    // listener. Solid delegates onClick to the document too, so stopPropagation
    // cannot stop it: stopImmediatePropagation (as the Volume slider does) can.
    // Item handlers sit deeper and have already run by the time this fires.
    <div onClick={(e) => e.stopImmediatePropagation()}>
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
              <Show when={server.iconURL}>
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
              </Show>
              <span>{server.name}</span>
              <Show when={isSent()}>
                <Symbol size={20}>check</Symbol>
              </Show>
              <Show when={isSending()}>
                <Symbol size={20}>progress_activity</Symbol>
              </Show>
            </ContextMenuItem>
          );
        }}
      </For>
    </div>
  );
}
