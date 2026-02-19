import { For, Show, createMemo, createSignal } from "solid-js";

import { Trans, useLingui } from "@lingui-solid/solid/macro";
import { useNavigate } from "@solidjs/router";
import { css } from "styled-system/css";

import { useClient } from "@revolt/client";
import { CONFIGURATION } from "@revolt/common";
import { dismissFloatingElements, showToast } from "@revolt/ui";

import { ContextMenuButton } from "./ContextMenu";

/**
 * SubMenu listing servers where the current user can create invites,
 * with a search filter. Clicking a server entry sends an invite link
 * to the target user via DM.
 */
export function InviteToServerSubMenu(props: { userId: string }) {
  const client = useClient();
  const navigate = useNavigate();
  const { t } = useLingui();

  const [search, setSearch] = createSignal("");
  const [sending, setSending] = createSignal(false);

  /**
   * All servers where the current user has InviteOthers on at least one channel
   */
  const eligibleServers = createMemo(() =>
    [...client().servers.values()].filter((server) =>
      server.channels.some((channel) =>
        channel.havePermission("InviteOthers"),
      ),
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
   * Handle clicking a server: create invite → open DM → send message → navigate
   */
  async function sendInvite(serverId: string) {
    if (sending()) return;
    setSending(true);

    try {
      const server = client().servers.get(serverId);
      if (!server) return;

      // Find first channel in this server with InviteOthers permission
      const channel = server.orderedChannels
        .flatMap((cat) => cat.channels)
        .find((ch) => ch.havePermission("InviteOthers"));

      if (!channel) {
        showToast(t`Could not find an invitable channel in ${server.name}`, "error");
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

      // Step 4: Navigate to DM channel
      navigate(dmChannel.path);

      // Step 5: Show success toast
      showToast(t`Invite sent to ${user.displayName}`);

      // Step 6: Close the context menu
      dismissFloatingElements();
    } finally {
      setSending(false);
    }
  }

  const showSearch = () => eligibleServers().length > 5;

  return (
    <>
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
          <ContextMenuButton _titleCase={false} aria-disabled="true">
            <Trans>No servers found</Trans>
          </ContextMenuButton>
        }
      >
        {(server) => (
          <ContextMenuButton
            _titleCase={false}
            aria-label={t`Invite to ${server.name}`}
            aria-disabled={sending() || undefined}
            onClick={() => sendInvite(server.id)}
            class={css({
              "& span": {
                minWidth: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              },
            })}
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
            {server.name}
          </ContextMenuButton>
        )}
      </For>
    </>
  );
}
