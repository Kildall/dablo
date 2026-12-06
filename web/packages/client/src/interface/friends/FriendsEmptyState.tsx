import { Trans } from "@lingui/solid/macro";
import { styled } from "styled-system/jsx";

import { Button, Text } from "@revolt/ui";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

/**
 * Shown on the friends lists when the user has no friends yet
 */
export function FriendsEmptyState(props: { onAddFriend: () => void }) {
  return (
    <Base>
      <Symbol size={48}>group</Symbol>
      <Text class="title" size="medium">
        <Trans>Your friends list is empty</Trans>
      </Text>
      <Text class="body">
        <Trans>Add friends to start chatting!</Trans>
      </Text>
      <Button variant="filled" onPress={() => props.onAddFriend()}>
        <Trans>Add Friend</Trans>
      </Button>
    </Base>
  );
}

const Base = styled("div", {
  base: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    textAlign: "center",
    gap: "var(--gap-md)",
    padding: "var(--gap-xl)",
    color: "var(--md-sys-color-on-surface-variant)",
  },
});
