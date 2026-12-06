import { createFormControl, createFormGroup } from "solid-forms";
import { Show, createEffect, createSignal, on } from "solid-js";

import { Trans, useLingui } from "@lingui/solid/macro";
import { useQueryClient } from "@tanstack/solid-query";
import { styled } from "styled-system/jsx";

import { Column, Dialog, DialogProps, Form2 } from "@revolt/ui";

import { useModals } from "..";
import { Modals } from "../types";

import {
  type InvitePayloadField,
  buildInvitePayload,
} from "./registrationInvitePayload";
import { createSubmitGuard } from "./submitGuard";

/**
 * Modal to create a new registration invite (instance admins only)
 */
export function CreateRegistrationInviteModal(
  props: DialogProps & Modals & { type: "create_registration_invite" },
) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const { showError } = useModals();

  const group = createFormGroup({
    code: createFormControl(""),
    maxUses: createFormControl(""),
    expiresAt: createFormControl(""),
  });

  const [invalid, setInvalid] = createSignal<InvitePayloadField>();

  const message = (field: InvitePayloadField) => {
    if (invalid() !== field) return undefined;
    switch (field) {
      case "code":
        return t`Use 3-64 letters, numbers, hyphens or underscores.`;
      case "maxUses":
        return t`Max uses must be a whole number of at least 1.`;
      case "expiresAt":
        return t`Expiry must be a valid date and time in the future.`;
    }
  };

  // clear the error once the user edits the offending field again
  for (const field of ["code", "maxUses", "expiresAt"] as const) {
    createEffect(
      on(
        () => group.controls[field].value,
        () =>
          setInvalid((current) => (current === field ? undefined : current)),
        { defer: true },
      ),
    );
  }

  // one request at a time: a double click must not create two invites
  const [busy, setBusy] = createSignal(false);
  const guard = createSubmitGuard(setBusy);

  function onSubmit() {
    return guard(async () => {
      const result = buildInvitePayload(
        {
          code: group.controls.code.value,
          maxUses: group.controls.maxUses.value,
          expiresAt: group.controls.expiresAt.value,
        },
        new Date(),
      );

      if (!result.ok) {
        setInvalid(result.field);
        return;
      }

      try {
        await props.client.createRegistrationInvite(result.data);

        // refresh the list on the admin page
        await queryClient.invalidateQueries({
          queryKey: ["admin", "registration-invites"],
        });

        props.onClose();
      } catch (error) {
        showError(error);
      }
    });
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
          isDisabled: busy() || !Form2.canSubmit(group),
        },
      ]}
      isDisabled={group.isPending || busy()}
    >
      <form onSubmit={submit}>
        <Column>
          <Form2.TextField
            name="code"
            control={group.controls.code}
            label={t`Custom Code`}
            placeholder={t`Leave empty for auto-generated code`}
            helper={t`Alphanumeric characters, hyphens, and underscores (3-64 chars)`}
          />
          <FieldError message={message("code")} />

          <Form2.TextField
            name="maxUses"
            type="number"
            control={group.controls.maxUses}
            label={t`Max Uses`}
            placeholder={t`Unlimited`}
          />
          <FieldError message={message("maxUses")} />

          <Form2.TextField
            name="expiresAt"
            type="datetime-local"
            control={group.controls.expiresAt}
            label={t`Expires At`}
          />
          <FieldError message={message("expiresAt")} />
        </Column>
      </form>
    </Dialog>
  );
}

function FieldError(props: { message?: string }) {
  return (
    <Show when={props.message}>
      <ErrorText role="alert">{props.message}</ErrorText>
    </Show>
  );
}

const ErrorText = styled("small", {
  base: {
    color: "var(--md-sys-color-error)",
  },
});
