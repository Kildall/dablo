import { For, Match, Switch } from "solid-js";

import { Trans, useLingui } from "@lingui-solid/solid/macro";
import { useQuery, useQueryClient } from "@tanstack/solid-query";
import { RegistrationInvite } from "stoat.js";
import { styled } from "styled-system/jsx";

import { useClient } from "@revolt/client";
import { useUser } from "@revolt/markdown/users";
import { useModals } from "@revolt/modal";
import {
  Avatar,
  Button,
  CircularProgress,
  Column,
  DataTable,
  Row,
  Text,
  Time,
} from "@revolt/ui";

import MdAdd from "@material-design-icons/svg/outlined/add.svg?component-solid";
import MdDelete from "@material-design-icons/svg/outlined/delete.svg?component-solid";
import MdContentCopy from "@material-design-icons/svg/outlined/content_copy.svg?component-solid";

/**
 * Compute status for a registration invite
 */
function getInviteStatus(
  invite: RegistrationInvite,
  t: any,
): {
  label: string;
  color: string;
} {
  if (invite.revoked) {
    return { label: t`Revoked`, color: "var(--md-sys-color-error)" };
  }

  if (invite.expires_at && new Date(invite.expires_at) < new Date()) {
    return { label: t`Expired`, color: "var(--md-sys-color-error)" };
  }

  if (
    invite.max_uses !== undefined &&
    invite.times_used >= invite.max_uses
  ) {
    return { label: t`Fully Used`, color: "var(--md-sys-color-tertiary)" };
  }

  return { label: t`Active`, color: "var(--md-sys-color-primary)" };
}

/**
 * List and manage registration invites
 */
export default function RegistrationInvites() {
  const { t } = useLingui();
  const client = useClient();
  const queryClient = useQueryClient();
  const modals = useModals();

  const query = useQuery(() => ({
    queryKey: ["admin", "registration-invites"],
    queryFn: () => client().listRegistrationInvites(),
  }));

  async function deleteInvite(code: string) {
    try {
      await client().deleteRegistrationInvite(code);
      queryClient.invalidateQueries({
        queryKey: ["admin", "registration-invites"],
      });
    } catch (error) {
      modals.showError(error);
    }
  }

  async function copyToClipboard(code: string) {
    try {
      await navigator.clipboard.writeText(code);
    } catch (error) {
      modals.showError(error);
    }
  }

  return (
    <Column>
      <Row style={{ "justify-content": "flex-end" }}>
        <Button
          variant="filled"
          onPress={() => {
            modals.openModal({ type: "create_registration_invite" });
          }}
        >
          <MdAdd />
          <Trans>Create Invite</Trans>
        </Button>
      </Row>

      <DataTable
        columns={[
          <Trans>Code</Trans>,
          <Trans>Status</Trans>,
          <Trans>Uses</Trans>,
          <Trans>Created By</Trans>,
          <Trans>Expires</Trans>,
          <></>,
        ]}
        itemCount={query.data?.length}
      >
        {(page, itemsPerPage) => (
          <Switch>
            <Match when={query.isLoading}>
              <DataTable.Row>
                <DataTable.Cell colspan={6}>
                  <CircularProgress />
                </DataTable.Cell>
              </DataTable.Row>
            </Match>
            <Match when={query.isError}>
              <DataTable.Row>
                <DataTable.Cell colspan={6}>
                  <Text class="label">
                    <Trans>Error loading invites</Trans>
                  </Text>
                </DataTable.Cell>
              </DataTable.Row>
            </Match>
            <Match when={query.data && query.data.length === 0}>
              <DataTable.Row>
                <DataTable.Cell colspan={6}>
                  <Text class="label">
                    <Trans>No invites yet</Trans>
                  </Text>
                </DataTable.Cell>
              </DataTable.Row>
            </Match>
            <Match when={query.data && query.data.length > 0}>
              <For
                each={query.data!.slice(
                  page * itemsPerPage,
                  page * itemsPerPage + itemsPerPage,
                )}
              >
                {(item) => {
                  const status = getInviteStatus(item, t);
                  const creator = useUser(() => item.created_by);
                  return (
                    <DataTable.Row>
                      <DataTable.Cell>
                        <Row align>
                          <Text>{item.code}</Text>
                          <Button
                            size="icon"
                            variant="text"
                            use:floating={{
                              tooltip: {
                                placement: "bottom",
                                content: t`Copy Code`,
                              },
                            }}
                            onPress={() => copyToClipboard(item.code)}
                          >
                            <MdContentCopy />
                          </Button>
                        </Row>
                      </DataTable.Cell>
                      <DataTable.Cell>
                        <StatusBadge style={{ color: status.color }}>
                          {status.label}
                        </StatusBadge>
                      </DataTable.Cell>
                      <DataTable.Cell>
                        {item.times_used} /{" "}
                        {item.max_uses !== undefined ? item.max_uses : "∞"}
                      </DataTable.Cell>
                      <DataTable.Cell>
                        <Row align>
                          <Avatar
                            src={creator().avatar}
                            size={24}
                            fallback={creator().username}
                          />
                          <Text class="label">{creator().username}</Text>
                        </Row>
                      </DataTable.Cell>
                      <DataTable.Cell>
                        {item.expires_at ? (
                          <Time value={item.expires_at} format="datetime" />
                        ) : (
                          <Trans>Never</Trans>
                        )}
                      </DataTable.Cell>
                      <DataTable.Cell width="40px">
                        <Button
                          size="icon"
                          variant="filled"
                          use:floating={{
                            tooltip: {
                              placement: "bottom",
                              content: t`Delete Invite`,
                            },
                          }}
                          onPress={() => deleteInvite(item.code)}
                        >
                          <MdDelete />
                        </Button>
                      </DataTable.Cell>
                    </DataTable.Row>
                  );
                }}
              </For>
            </Match>
          </Switch>
        )}
      </DataTable>
    </Column>
  );
}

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
