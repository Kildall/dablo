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
  Checkbox,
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
  TextField,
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
 * Styled container for the search input in selection mode
 */
const SearchContainer = styled("div", {
  base: {
    paddingBlock: "var(--gap-sm)",
  },
});

/**
 * Floating action bar that slides up from the bottom during selection mode
 */
const FloatingBar = styled("div", {
  base: {
    position: "sticky",
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    padding: "var(--gap-md)",
    background: "var(--md-sys-color-surface-container-high)",
    borderRadius: "12px 12px 0 0",
    boxShadow: "0 -2px 8px rgba(0,0,0,0.15)",
    display: "flex",
    flexDirection: "column",
    gap: "var(--gap-sm)",
    transform: "translateY(0)",
    transition: "transform 0.25s ease, opacity 0.25s ease",
    opacity: 1,

    "&[data-hidden]": {
      transform: "translateY(100%)",
      opacity: 0,
      pointerEvents: "none",
    },
  },
});

/**
 * Checkbox wrapper with enter/exit animation
 */
const CheckboxWrapper = styled("div", {
  base: {
    display: "flex",
    alignItems: "center",
    flexShrink: 0,
  },
});

/**
 * Friends menu
 */
export function Friends() {
  const { t } = useLingui();
  const client = useClient();
  const navigate = useNavigate();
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
   * Selection mode state
   */
  const [selectionMode, setSelectionMode] = createSignal(false);
  const [selectedFriends, setSelectedFriends] = createSignal<Set<string>>(
    new Set(),
  );
  const [searchFilter, setSearchFilter] = createSignal("");
  const [groupName, setGroupName] = createSignal("");
  const [isCreating, setIsCreating] = createSignal(false);

  /**
   * Enter selection mode
   */
  function enterSelectionMode() {
    setSelectionMode(true);
    setSelectedFriends(new Set<string>());
    setSearchFilter("");
    setGroupName("");
  }

  /**
   * Exit selection mode
   */
  function exitSelectionMode() {
    setSelectionMode(false);
    setSelectedFriends(new Set<string>());
    setSearchFilter("");
    setGroupName("");
  }

  /**
   * Toggle a friend's selection
   */
  function toggleFriend(userId: string) {
    setSelectedFriends((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) {
        next.delete(userId);
      } else {
        next.add(userId);
      }
      return next;
    });
  }

  /**
   * Create the group DM with selected friends
   */
  async function createGroupDM() {
    const selected = selectedFriends();
    if (selected.size === 0) return;

    setIsCreating(true);
    try {
      const name =
        groupName().trim() ||
        t`Group with ${Array.from(selected)
          .map(
            (id) => client()!.users.get(id)?.displayName ?? t`Unknown`,
          )
          .join(", ")}`;
      const channel = await client()!.channels.createGroup(
        name,
        Array.from(selected),
      );
      exitSelectionMode();
      navigate(`/channel/${channel.id}`);
      showToast(t`Group created successfully`);
    } catch {
      showToast(t`Failed to create group`, "error");
    } finally {
      setIsCreating(false);
    }
  }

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

  /**
   * Filtered friends list for selection mode search
   */
  const filteredFriends = createMemo(() => {
    const filter = searchFilter().toLowerCase();
    if (!filter) return lists().friends;
    return lists().friends.filter((user) =>
      user.displayName.toLowerCase().includes(filter),
    );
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
        <Show
          when={!selectionMode()}
          fallback={
            <>
              <Trans>Select Friends</Trans>
              <div style={{ "margin-left": "auto" }}>
                <Button
                  variant="text"
                  onPress={exitSelectionMode}
                  aria-label={t`Cancel selection`}
                >
                  <Trans>Cancel</Trans>
                </Button>
              </div>
            </>
          }
        >
          <Trans>Friends</Trans>
          <div
            style={{
              "margin-left": "auto",
              display: "flex",
              gap: "var(--gap-sm)",
            }}
          >
            <Button
              variant="tonal"
              onPress={enterSelectionMode}
              aria-label={t`New group`}
            >
              <Symbol>group_add</Symbol>
              <Trans>New Group</Trans>
            </Button>
          </div>
        </Show>
      </Header>

      <main class={main()}>
        <div
          style={{
            position: "relative",
            "min-height": 0,
          }}
        >
          <Show when={!selectionMode()}>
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
              <NavigationRailItem
                icon={<Symbol>all_inbox</Symbol>}
                value="all"
              >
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
              <NavigationRailItem
                icon={<Symbol>block</Symbol>}
                value="blocked"
              >
                <Trans>Blocked</Trans>
              </NavigationRailItem>
            </NavigationRail>
          </Show>

          <Deferred>
            <div class="FriendsList" ref={scrollTargetElement} use:scrollable>
              <Show
                when={selectionMode()}
                fallback={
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
                              openModal({
                                type: "add_friend",
                                client: client(),
                              })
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
                              openModal({
                                type: "add_friend",
                                client: client(),
                              })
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
                }
              >
                <SearchContainer>
                  <TextField
                    value={searchFilter()}
                    variant="filled"
                    placeholder={t`Search friends...`}
                    aria-label={t`Search friends`}
                    onKeyUp={(e) => setSearchFilter(e.currentTarget.value)}
                  />
                </SearchContainer>
                <People
                  title={t`Friends`}
                  users={filteredFriends()}
                  scrollTargetElement={targetSignal}
                  selectionMode
                  selectedFriends={selectedFriends()}
                  onToggleFriend={toggleFriend}
                />
                <FloatingBar
                  data-hidden={selectedFriends().size === 0 ? "" : undefined}
                  role="toolbar"
                  aria-label={t`Group creation actions`}
                >
                  <Text class="body" size="medium">
                    <Trans>
                      {selectedFriends().size}{" "}
                      {selectedFriends().size === 1
                        ? t`friend selected`
                        : t`friends selected`}
                    </Trans>
                  </Text>
                  <TextField
                    value={groupName()}
                    variant="filled"
                    placeholder={t`Group name (optional)`}
                    aria-label={t`Group name`}
                    onKeyUp={(e) => setGroupName(e.currentTarget.value)}
                  />
                  <Row gap="sm" style={{ "justify-content": "flex-end" }}>
                    <Button
                      variant="filled"
                      onPress={createGroupDM}
                      isDisabled={
                        selectedFriends().size === 0 || isCreating()
                      }
                      aria-label={t`Create group`}
                    >
                      <Show when={isCreating()} fallback={<Trans>Create Group</Trans>}>
                        <Trans>Creating...</Trans>
                      </Show>
                      <Symbol>arrow_forward</Symbol>
                    </Button>
                  </Row>
                </FloatingBar>
              </Show>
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
  selectionMode?: boolean;
  selectedFriends?: Set<string>;
  onToggleFriend?: (userId: string) => void;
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
              showActions={props.selectionMode ? false : props.showActions}
              selectionMode={props.selectionMode}
              selected={props.selectedFriends?.has(item.item.id)}
              onToggleSelection={props.onToggleFriend}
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
  props: {
    user: User;
    showActions?: boolean;
    selectionMode?: boolean;
    selected?: boolean;
    onToggleSelection?: (userId: string) => void;
  } & Omit<JSX.AnchorHTMLAttributes<HTMLAnchorElement>, "href">,
) {
  const { t } = useLingui();
  const { openModal } = useModals();
  const navigate = useNavigate();
  const [local, remote] = splitProps(props, [
    "user",
    "showActions",
    "selectionMode",
    "selected",
    "onToggleSelection",
  ]);

  return (
    <EntryAnchor
      {...remote}
      use:floating={
        local.selectionMode
          ? undefined
          : {
              contextMenu: () => <UserContextMenu user={local.user} />,
            }
      }
      onClick={() => {
        if (local.selectionMode) {
          local.onToggleSelection?.(local.user.id);
        } else {
          openModal({ type: "user_profile", user: local.user });
        }
      }}
      aria-selected={local.selectionMode ? local.selected : undefined}
      role={local.selectionMode ? "option" : undefined}
    >
      <ListItem>
        <Show when={local.selectionMode}>
          <CheckboxWrapper slot="icon">
            <Checkbox
              checked={local.selected}
              aria-label={t`Select ${local.user.displayName}`}
              onChange={() => local.onToggleSelection?.(local.user.id)}
            />
          </CheckboxWrapper>
        </Show>
        <Avatar
          slot={local.selectionMode ? undefined : "icon"}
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
        <Show when={local.showActions && !local.selectionMode}>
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
