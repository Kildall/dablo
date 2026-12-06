import {
  type JSX,
  For,
  Match,
  Show,
  Switch,
  createEffect,
  onCleanup,
} from "solid-js";

import { Trans, useLingui } from "@lingui/solid/macro";
import type { RegistrationInvite } from "@stoat/lib/dablo/types";
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { css } from "styled-system/css";
import { styled } from "styled-system/jsx";

import { useClient } from "@revolt/client";
import { useModals } from "@revolt/modal";
import {
  Avatar,
  Button,
  CircularProgress,
  Column,
  DataTable,
  Row,
  Symbol,
  Text,
  Time,
} from "@revolt/ui";

import { type InviteStatus, inviteStatus } from "./inviteStatus";
import {
  collectUserIds,
  createUserResolver,
  isUserId,
  userLabel,
} from "./inviteUsers";

const COLUMNS = 7;

const QUERY_KEY = ["admin", "registration-invites"];

const STATUS_COLOUR: Record<InviteStatus, string> = {
  active: "var(--md-sys-color-primary)",
  expired: "var(--md-sys-color-error)",
  used_up: "var(--md-sys-color-tertiary)",
  revoked: "var(--md-sys-color-error)",
};

/**
 * List and manage registration invites (instance admins only)
 */
export default function RegistrationInvites() {
  const { t } = useLingui();
  const client = useClient();
  const queryClient = useQueryClient();
  const { showError, openModal } = useModals();

  const query = useQuery(() => ({
    queryKey: QUERY_KEY,
    queryFn: () => client().listRegistrationInvites(),
  }));

  // a malformed body must never reach the table
  const invites = () => (Array.isArray(query.data) ? query.data : undefined);

  // names of creators and claimants: cached users cost nothing, the rest are
  // fetched once each through a small queue (see inviteUsers.ts)
  const resolver = createUserResolver({
    isCached: (id) => client().users.has(id),
    fetch: (id) => client().users.fetch(id),
    onError: (id, error) =>
      console.warn(`Could not load user ${id} for the invite list`, error),
  });
  onCleanup(resolver.dispose);
  createEffect(() => {
    const list = invites();
    if (list) resolver.request(collectUserIds(list));
  });
  const nameOf = (id: string) => client().users.get(id)?.displayName;

  async function revokeInvite(code: string) {
    try {
      await client().revokeRegistrationInvite(code);
      await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    } catch (error) {
      showError(error);
    }
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
    } catch (error) {
      showError(error);
    }
  }

  function statusLabel(status: InviteStatus) {
    switch (status) {
      case "active":
        return t`Active`;
      case "expired":
        return t`Expired`;
      case "used_up":
        return t`Used up`;
      case "revoked":
        return t`Revoked`;
    }
  }

  return (
    <Column>
      <Row style={{ "justify-content": "flex-end" }}>
        <Button
          group="standard"
          onPress={() =>
            openModal({ type: "create_registration_invite", client: client() })
          }
        >
          <Symbol size={20}>add</Symbol>
          <Trans>Create Invite</Trans>
        </Button>
      </Row>

      <DataTable
        columns={[
          <Trans>Code</Trans>,
          <Trans>Status</Trans>,
          <Trans>Uses</Trans>,
          <Trans>Claimed by</Trans>,
          <Trans>Created by</Trans>,
          <Trans>Expires</Trans>,
          <></>,
        ]}
        itemCount={invites()?.length}
      >
        {(page, itemsPerPage) => (
          <Switch>
            <Match when={query.isError}>
              <MessageRow>
                <Trans>Could not load invites</Trans>
              </MessageRow>
            </Match>
            <Match when={invites()}>
              {(list) => (
                <Show
                  when={list().length > 0}
                  fallback={
                    <MessageRow>
                      <Trans>No invites yet</Trans>
                    </MessageRow>
                  }
                >
                  <For
                    each={list().slice(
                      page * itemsPerPage,
                      page * itemsPerPage + itemsPerPage,
                    )}
                  >
                    {(item) => (
                      <InviteRow
                        invite={item}
                        statusLabel={statusLabel}
                        nameOf={nameOf}
                        onCopy={() => copyCode(item.code)}
                        onRevoke={() => revokeInvite(item.code)}
                      />
                    )}
                  </For>
                </Show>
              )}
            </Match>
            <Match when={true}>
              <DataTable.Row>
                <DataTable.Cell colspan={COLUMNS}>
                  <CircularProgress />
                </DataTable.Cell>
              </DataTable.Row>
            </Match>
          </Switch>
        )}
      </DataTable>
    </Column>
  );
}

function MessageRow(props: { children: JSX.Element }) {
  return (
    <DataTable.Row>
      <DataTable.Cell colspan={COLUMNS}>
        <Text class="label">{props.children}</Text>
      </DataTable.Cell>
    </DataTable.Row>
  );
}

function InviteRow(props: {
  invite: RegistrationInvite;
  statusLabel: (status: InviteStatus) => string;
  nameOf: (id: string) => string | undefined;
  onCopy: () => void;
  onRevoke: () => void;
}) {
  const { t } = useLingui();
  const client = useClient();
  const creator = () =>
    isUserId(props.invite.created_by)
      ? client().users.get(props.invite.created_by)
      : undefined;
  const status = () => inviteStatus(props.invite, new Date());

  return (
    <DataTable.Row>
      <DataTable.Cell class={codeCell}>
        {props.invite.code}
        <Button
          size="icon"
          variant="text"
          use:floating={{
            tooltip: { placement: "bottom", content: t`Copy Code` },
          }}
          onPress={() => props.onCopy()}
        >
          <Symbol size={20}>content_copy</Symbol>
        </Button>
      </DataTable.Cell>
      <DataTable.Cell>
        <StatusBadge style={{ color: STATUS_COLOUR[status()] }}>
          {props.statusLabel(status())}
        </StatusBadge>
      </DataTable.Cell>
      <DataTable.Cell>
        {props.invite.times_used} /{" "}
        {props.invite.max_uses !== undefined ? props.invite.max_uses : "∞"}
      </DataTable.Cell>
      <DataTable.Cell>
        <Show when={props.invite.claims.length > 0} fallback="—">
          <For each={props.invite.claims}>
            {(claim, index) => (
              <>
                <Show when={index() > 0}>, </Show>
                <Claimant
                  label={userLabel(claim.user_id, props.nameOf)}
                  claimedAt={claim.claimed_at}
                />
              </>
            )}
          </For>
        </Show>
      </DataTable.Cell>
      <DataTable.Cell>
        <Row align>
          <Show when={creator()}>
            {(user) => <Avatar src={user().animatedAvatarURL} size={24} />}
          </Show>
          <Text class="label">
            {userLabel(props.invite.created_by, props.nameOf)}
          </Text>
        </Row>
      </DataTable.Cell>
      <DataTable.Cell>
        <Show when={props.invite.expires_at} fallback={<Trans>Never</Trans>}>
          {(expiresAt) => <Time value={expiresAt()} format="datetime" />}
        </Show>
      </DataTable.Cell>
      <DataTable.Cell width="40px">
        <Show when={!props.invite.revoked}>
          <Button
            size="icon"
            variant="_error"
            use:floating={{
              tooltip: { placement: "bottom", content: t`Revoke Invite` },
            }}
            onPress={() => props.onRevoke()}
          >
            <Symbol size={20}>block</Symbol>
          </Button>
        </Show>
      </DataTable.Cell>
    </DataTable.Row>
  );
}

/**
 * A user that claimed an invite, with the claim time in a tooltip
 */
function Claimant(props: { label: string; claimedAt: string }) {
  return (
    <span
      use:floating={{
        tooltip: {
          placement: "bottom",
          content: <Time value={props.claimedAt} format="datetime" />,
          aria: new Date(props.claimedAt).toLocaleString(),
        },
      }}
    >
      {props.label}
    </span>
  );
}

const codeCell = css({
  "& button": {
    display: "inline-block",
    verticalAlign: "middle",
    marginLeft: "var(--gap-sm)",
  },
});

const StatusBadge = styled("span", {
  base: {
    display: "inline-flex",
    alignItems: "center",
    padding: "var(--gap-xs) var(--gap-sm)",
    borderRadius: "var(--borderRadius-sm)",
    fontSize: "var(--typography-label-small-size)",
    fontWeight: "var(--typography-label-small-weight)",
    backgroundColor: "color-mix(in srgb, currentColor 20%, transparent)",
  },
});
