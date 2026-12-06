import { useLingui } from "@lingui/solid/macro";
import type { User } from "@stoat/lib";
import { styled } from "styled-system/jsx";

import { useModals } from "@revolt/modal";
import { useNavigate } from "@revolt/routing";
import { IconButton } from "@revolt/ui";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

/**
 * Hover / focus revealed actions for a friend row (the parent row reveals
 * elements with the `FriendQuickActions` class)
 */
export function FriendQuickActions(props: { user: User }) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const { showError } = useModals();

  const message = async () => {
    try {
      navigate((await props.user.openDM()).path);
    } catch (error) {
      showError(error);
    }
  };

  return (
    <Actions class="FriendQuickActions" onClick={(e) => e.stopPropagation()}>
      <IconButton aria-label={t`Message`} onPress={message}>
        <Symbol>chat</Symbol>
      </IconButton>
    </Actions>
  );
}

const Actions = styled("div", {
  base: {
    position: "absolute",
    insetBlock: 0,
    insetInlineEnd: "var(--gap-md)",
    display: "flex",
    alignItems: "center",
  },
});
