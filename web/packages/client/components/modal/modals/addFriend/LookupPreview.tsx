import { Match, Switch } from "solid-js";

import { useLingui } from "@lingui/solid/macro";
import type { User } from "@stoat/lib";
import { styled } from "styled-system/jsx";

import { Avatar, CircularProgress } from "@revolt/ui";

import type { LookupState } from "./lookupScheduler";

/**
 * Live preview of the user an Add Friend form points at
 */
export function LookupPreview(props: { state: LookupState<User> }) {
  const { t } = useLingui();

  return (
    <Switch>
      <Match when={props.state.status === "loading"}>
        <Box>
          <CircularProgress />
        </Box>
      </Match>
      <Match
        when={(() => {
          const s = props.state;
          return s.status === "found" ? s.user : undefined;
        })()}
      >
        {(user) => (
          <Box>
            <Avatar src={user().animatedAvatarURL} size={40} />
            <Names>
              <strong>{user().displayName}</strong>
              <span>
                {user().username}#{user().discriminator}
              </span>
            </Names>
          </Box>
        )}
      </Match>
      <Match when={props.state.status === "not_found"}>
        <Box>{t`No user with that name and tag.`}</Box>
      </Match>
      <Match when={props.state.status === "error"}>
        <Box>{t`Could not look up this user.`}</Box>
      </Match>
    </Switch>
  );
}

const Box = styled("div", {
  base: {
    display: "flex",
    alignItems: "center",
    gap: "var(--gap-md)",
    paddingInline: "16px",
    paddingTop: "var(--gap-md)",
    fontSize: "14px",
    color: "var(--md-sys-color-on-surface-variant)",
  },
});

const Names = styled("div", {
  base: {
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
  },
});
