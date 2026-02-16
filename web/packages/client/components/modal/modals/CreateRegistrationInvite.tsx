import { createFormControl, createFormGroup } from "solid-forms";

import { Trans, useLingui } from "@lingui-solid/solid/macro";
import { useQueryClient } from "@tanstack/solid-query";
import { styled } from "styled-system/jsx";

import { useClient } from "@revolt/client";
import { Dialog, DialogProps, Form2 } from "@revolt/ui";

import { useModals } from "..";
import { Modals } from "../types";

/**
 * Modal to create a new registration invite
 */
export function CreateRegistrationInviteModal(
  props: DialogProps & Modals & { type: "create_registration_invite" },
) {
  const { t } = useLingui();
  const client = useClient();
  const queryClient = useQueryClient();
  const { showError } = useModals();

  const group = createFormGroup({
    code: createFormControl(""),
    maxUses: createFormControl(""),
    expiresAt: createFormControl(""),
  });

  async function onSubmit() {
    try {
      const data: {
        code?: string;
        max_uses?: number;
        expires_at?: string;
      } = {};

      // Only include fields with values
      if (group.controls.code.value.trim()) {
        data.code = group.controls.code.value.trim();
      }

      if (group.controls.maxUses.value.trim()) {
        const maxUses = parseInt(group.controls.maxUses.value, 10);
        if (!isNaN(maxUses) && maxUses > 0) {
          data.max_uses = maxUses;
        }
      }

      if (group.controls.expiresAt.value.trim()) {
        data.expires_at = group.controls.expiresAt.value.trim();
      }

      await client().createRegistrationInvite(data);

      // Invalidate query to refresh the list
      queryClient.invalidateQueries({
        queryKey: ["admin", "registration-invites"],
      });

      props.onClose();
    } catch (error) {
      showError(error);
    }
  }

  const submit = Form2.useSubmitHandler(group, onSubmit);

  return (
    <Dialog
      minWidth={420}
      show={props.show}
      onClose={props.onClose}
      title={<Trans>Create Registration Invite</Trans>}
      actions={[
        { text: <Trans>Close</Trans> },
        {
          text: <Trans>Create</Trans>,
          onClick: () => {
            onSubmit();
            return false;
          },
        },
      ]}
      isDisabled={group.isPending}
    >
      <form onSubmit={submit}>
        <Form2.TextField
          name="code"
          control={group.controls.code}
          label={t`Custom Code`}
          placeholder={t`Leave empty for auto-generated code`}
        />
        <HelperText>
          <Trans>Alphanumeric characters, hyphens, and underscores (3-64 chars)</Trans>
        </HelperText>

        <Form2.TextField
          name="maxUses"
          control={group.controls.maxUses}
          label={t`Max Uses`}
          placeholder={t`Unlimited`}
        />

        <Form2.TextField
          name="expiresAt"
          control={group.controls.expiresAt}
          label={t`Expires At (ISO 8601)`}
          placeholder={t`e.g., 2026-12-31T23:59:59Z`}
        />
      </form>
    </Dialog>
  );
}

const HelperText = styled("div", {
  base: {
    fontSize: "0.875rem",
    opacity: 0.7,
    marginTop: "-8px",
    marginBottom: "8px",
  },
});
