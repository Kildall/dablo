import {
  Accessor,
  JSX,
  Match,
  Show,
  Switch,
  createMemo,
  createSignal,
  splitProps,
} from "solid-js";

import { Trans, useLingui } from "@lingui-solid/solid/macro";
import { VirtualContainer } from "@minht11/solid-virtual-container";
import type { User } from "stoat.js";
import { styled } from "styled-system/jsx";

import { UserContextMenu } from "@revolt/app";
import { useClient } from "@revolt/client";
import { useModals } from "@revolt/modal";
import { useNavigate } from "@revolt/routing";
import {
  Avatar,
  Badge,
  Button,
  Column,
  Deferred,
  Header,
  IconButton,
  List,
  ListItem,
  ListSubheader,
  NavigationRail,
  NavigationRailItem,
  OverflowingText,
  Row,
  Text,
  UserStatus,
  main,
  showToast,
} from "@revolt/ui";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

import { HeaderIcon } from "./common/CommonHeader";

/**
 * Centered empty state container for the friends list
 */
const EmptyStateContainer = styled("div", {
  base: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: "var(--gap-lg)",
    padding: "var(--gap-xl)",
    flex: 1,
    textAlign: "center",
    color: "var(--md-sys-color-on-surface-variant)",
  },
});

/**
 * Base layout of the friends page
 */
const Base = styled("div", {
  base: {
    width: "100%",
    display: "flex",
    flexDirection: "column",

    "& .FriendsList": {
      height: "100%",
      paddingInline: "var(--gap-lg)",
    },
  },
});

/**
 * Friends menu
 */
export function Friends() {
  const { t } = useLingui();
  const client = useClient();
  const { openModal } = useModals();

  /**
   * Reference to the parent scroll container
   */
  let scrollTargetElement!: HTMLDivElement;

  /**
   * Signal required for reacting to ref changes
   */
  const targetSignal = () => scrollTargetElement;

  /**
   * Generate lists of all users
   */
  const lists = createMemo(() => {
    const list = client()!.users.toList();

    const friends = list
      .filter((user) => user.relationship === "Friend")
      .sort((a, b) => a.displayName.localeCompare(b.displayName));

    return {
      friends,
      online: friends.filter((user) => user.online),
      incoming: list
        .filter((user) => user.relationship === "Incoming")
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
      outgoing: list
        .filter((user) => user.relationship === "Outgoing")
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
      blocked: list
        .filter((user) => user.relationship === "Blocked")
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    };
  });

  const pending = () => {
    const incoming = lists().incoming;
    return incoming.length > 99 ? "99+" : incoming.length;
  };

  const [page, setPage] = createSignal("online");

  return (
    <Base>
      <Header placement="primary">
        <HeaderIcon>
          <Symbol>group</Symbol>
        </HeaderIcon>
        <Trans>Friends</Trans>
      </Header>

      <main class={main()}>
        <div
          style={{
            position: "relative",
            "min-height": 0,
          }}
        >
          <NavigationRail contained value={page} onValue={setPage}>
            <div style={{ "margin-top": "6px", "margin-bottom": "12px" }}>
              <IconButton
                variant="filled"
                shape="square"
                onPress={() =>
                  openModal({
                    type: "add_friend",
                    client: client(),
                  })
                }
                use:floating={{
                  tooltip: {
                    placement: "right",
                    content: t`Add a new friend`,
                  },
                }}
              >
                <Symbol>add</Symbol>
              </IconButton>
            </div>

            <NavigationRailItem
              icon={<Symbol>waving_hand</Symbol>}
              value="online"
            >
              <Trans>Online</Trans>
            </NavigationRailItem>
            <NavigationRailItem icon={<Symbol>all_inbox</Symbol>} value="all">
              <Trans>All</Trans>
            </NavigationRailItem>
            <NavigationRailItem
              icon={<Symbol>notifications</Symbol>}
              value="pending"
            >
              <Trans>Pending</Trans>
              <Show when={pending()}>
                <Badge slot="badge" variant="large">
                  {pending()}
                </Badge>
              </Show>
            </NavigationRailItem>
            <NavigationRailItem icon={<Symbol>block</Symbol>} value="blocked">
              <Trans>Blocked</Trans>
            </NavigationRailItem>
          </NavigationRail>

          <Deferred>
            <div class="FriendsList" ref={scrollTargetElement} use:scrollable>
              <Switch
                fallback={
                  <People
                    title="Online"
                    users={lists().online}
                    scrollTargetElement={targetSignal}
                    showActions
                    emptyState={
                      <FriendsEmptyState
                        onAddFriend={() =>
                          openModal({ type: "add_friend", client: client() })
                        }
                      />
                    }
                  />
                }
              >
                <Match when={page() === "all"}>
                  <People
                    title="All"
                    users={lists().friends}
                    scrollTargetElement={targetSignal}
                    showActions
                    emptyState={
                      <FriendsEmptyState
                        onAddFriend={() =>
                          openModal({ type: "add_friend", client: client() })
                        }
                      />
                    }
                  />
                </Match>
                <Match when={page() === "pending"}>
                  <People
                    title="Incoming"
                    users={lists().incoming}
                    scrollTargetElement={targetSignal}
                  />
                  <People
                    title="Outgoing"
                    users={lists().outgoing}
                    scrollTargetElement={targetSignal}
                  />
                </Match>
                <Match when={page() === "blocked"}>
                  <People
                    title="Blocked"
                    users={lists().blocked}
                    scrollTargetElement={targetSignal}
                  />
                </Match>
              </Switch>
            </div>
          </Deferred>
        </div>
      </main>
    </Base>
  );
}

/**
 * Welcoming empty state shown when the friends list is empty
 */
function FriendsEmptyState(props: { onAddFriend: () => void }) {
  return (
    <EmptyStateContainer>
      <Column align gap="sm">
        <Symbol size={48}>group</Symbol>
        <Text class="headline" size="small">
          <Trans>Your friends list is empty</Trans>
        </Text>
        <Text class="body" size="medium">
          <Trans>Add friends to start chatting!</Trans>
        </Text>
      </Column>
      <Row gap="sm">
        <Button variant="filled" onPress={props.onAddFriend}>
          <Trans>Add Friend</Trans>
        </Button>
      </Row>
    </EmptyStateContainer>
  );
}

/**
 * List of users
 */
function People(props: {
  users: User[];
  title: string;
  scrollTargetElement: Accessor<HTMLDivElement>;
  emptyState?: JSX.Element;
  showActions?: boolean;
}) {
  return (
    <List>
      <ListSubheader>
        {props.title} {"–"} {props.users.length}
      </ListSubheader>

      <Show when={props.users.length === 0}>
        <Show
          when={props.emptyState}
          fallback={
            <ListItem disabled>
              <Trans>Nobody here right now!</Trans>
            </ListItem>
          }
        >
          {props.emptyState}
        </Show>
      </Show>

      <VirtualContainer
        items={props.users}
        scrollTarget={props.scrollTargetElement()}
        itemSize={{ height: 58 }}
        // grid rendering:
        // itemSize={{ height: 60, width: 240 }}
        // crossAxisCount={(measurements) =>
        //   Math.floor(measurements.container.cross / measurements.itemSize.cross)
        // }
        // width: 100% needs to be removed from listentry below for this to work ^^^
      >
        {(item) => (
          <ContainerListEntry
            style={{
              ...item.style,
            }}
          >
            <Entry
              role="listitem"
              tabIndex={item.tabIndex}
              style={item.style}
              user={item.item}
              showActions={props.showActions}
            />
          </ContainerListEntry>
        )}
      </VirtualContainer>
    </List>
  );
}

const ContainerListEntry = styled("div", {
  base: {
    width: "100%",
  },
});

/**
 * Wrapper around the friend entry anchor that exposes hover state to children.
 * On hover, child elements with the `.entry-actions` class become visible.
 */
const EntryAnchor = styled("a", {
  base: {
    "& .entry-actions": {
      opacity: 0,
      transition: "opacity 0.15s ease",
    },
    "&:hover .entry-actions": {
      opacity: 1,
    },
    "&:focus-within .entry-actions": {
      opacity: 1,
    },
  },
});

/**
 * Container for hover-visible quick action buttons on a friend entry.
 * Hidden by default; revealed when the parent EntryAnchor is hovered.
 */
const EntryActions = styled("div", {
  base: {
    display: "flex",
    alignItems: "center",
    gap: "var(--gap-xs)",
    flexShrink: 0,
  },
});

/**
 * Single user entry
 */
function Entry(
  props: { user: User; showActions?: boolean } & Omit<
    JSX.AnchorHTMLAttributes<HTMLAnchorElement>,
    "href"
  >,
) {
  const { t } = useLingui();
  const { openModal } = useModals();
  const navigate = useNavigate();
  const [local, remote] = splitProps(props, ["user", "showActions"]);

  return (
    <EntryAnchor
      {...remote}
      use:floating={{
        contextMenu: () => <UserContextMenu user={local.user} />,
      }}
      onClick={() => openModal({ type: "user_profile", user: local.user })}
    >
      <ListItem>
        <Avatar
          slot="icon"
          size={36}
          src={local.user.animatedAvatarURL}
          holepunch={
            props.user.relationship === "Friend" ? "bottom-right" : "none"
          }
          overlay={
            <Show when={props.user.relationship === "Friend"}>
              <UserStatus.Graphic
                status={props.user.status?.presence ?? "Online"}
              />
            </Show>
          }
        />
        <OverflowingText>{local.user.displayName}</OverflowingText>
        <Show when={local.showActions}>
          <EntryActions
            class="entry-actions"
            slot="end-icon"
            onClick={(e: MouseEvent) => e.stopPropagation()}
          >
            <IconButton
              size="xs"
              aria-label={t`Message`}
              onPress={() => {
                local.user
                  .openDM()
                  .then((channel) => navigate(`/channel/${channel.id}`))
                  .catch(() => showToast(t`Failed to open DM`, "error"));
              }}
            >
              <Symbol>chat</Symbol>
            </IconButton>
            <IconButton
              size="xs"
              aria-label={t`Start voice call`}
              onPress={() => {
                local.user
                  .openDM()
                  .then((channel) => navigate(`/channel/${channel.id}`))
                  .catch(() => showToast(t`Failed to open DM`, "error"));
              }}
            >
              <Symbol>call</Symbol>
            </IconButton>
          </EntryActions>
        </Show>
      </ListItem>
    </EntryAnchor>
  );
}
