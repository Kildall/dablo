import { Trans } from "@lingui/solid/macro";
import { useMutation, useQueryClient } from "@tanstack/solid-query";

import { Dialog, DialogProps } from "@revolt/ui";

import { useModals } from "..";
import { Modals } from "../types";

/**
 * Modal to confirm revoking a registration invite (instance admins only)
 */
export function RevokeRegistrationInviteModal(
  props: DialogProps & Modals & { type: "revoke_registration_invite" },
) {
  const queryClient = useQueryClient();
  const { showError } = useModals();

  const revoke = useMutation(() => ({
    mutationFn: async () => {
      await props.client.revokeRegistrationInvite(props.code);

      // refresh the list on the admin page
      await queryClient.invalidateQueries({
        queryKey: ["admin", "registration-invites"],
      });
    },
    onError: showError,
  }));

  return (
    <Dialog
      show={props.show}
      onClose={props.onClose}
      title={<Trans>Revoke invite {props.code}?</Trans>}
      actions={[
        { text: <Trans>Cancel</Trans> },
        {
          text: <Trans>Revoke</Trans>,
          onClick: () => revoke.mutateAsync(),
        },
      ]}
      isDisabled={revoke.isPending}
    >
      <Trans>
        Nobody will be able to register with this code any more. This cannot be
        undone.
      </Trans>
    </Dialog>
  );
}
