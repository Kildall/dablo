import { JSX, Match, Show, Switch, createSignal, onCleanup } from "solid-js";
import {
  TrackLoop,
  TrackReference,
  TrackReferenceOrPlaceholder,
  VideoTrack,
  isTrackReference,
  useConnectionQualityIndicator,
  useEnsureParticipant,
  useIsMuted,
  useIsSpeaking,
  useMaybeTrackRefContext,
  useTrackRefContext,
  useTracks,
} from "solid-livekit-components";

import { getTrackReferenceId } from "@livekit/components-core";
import { ConnectionQuality, Track } from "livekit-client";
import { cva } from "styled-system/css";
import { styled } from "styled-system/jsx";

import { UserContextMenu } from "@revolt/app";
import { useUser } from "@revolt/markdown/users";
import { InRoom, useVoice } from "@revolt/rtc";
import { Avatar, IconButton } from "@revolt/ui/components/design";
import { OverflowingText } from "@revolt/ui/components/utils";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

import { VoiceStatefulUserIcons } from "../VoiceStatefulUserIcons";

import { useCallMessagesPanel } from "./CallMessagesPanelSlot";
import { VoiceCallCardActions } from "./VoiceCallCardActions";
import { VoiceCallCardStatus } from "./VoiceCallCardStatus";

/**
 * Call card (active)
 */
export function VoiceCallCardActiveRoom() {
  const voice = useVoice();
  const MessagesPanel = useCallMessagesPanel();
  const [showMessages, setShowMessages] = createSignal(false);
  const [focusedTrackId, setFocusedTrackId] = createSignal<string | null>(null);

  const channel = () => voice.channel();

  return (
    <View>
      <CallArea>
        <ParticipantSection>
          <Call>
            <InRoom>
              <Participants
                focusedTrackId={focusedTrackId()}
                onFocus={setFocusedTrackId}
              />
            </InRoom>
          </Call>
          <VoiceCallCardStatus />
          <VoiceCallCardActions
            size="sm"
            showMessages={showMessages()}
            onToggleMessages={() => setShowMessages((v) => !v)}
          />
        </ParticipantSection>
        <Show when={showMessages() && channel() && MessagesPanel}>
          <ResizablePanel>
            {MessagesPanel!({ channel: channel()! })}
          </ResizablePanel>
        </Show>
      </CallArea>
    </View>
  );
}

/**
 * Wrapper that makes its child resizable by dragging the left edge
 */
function ResizablePanel(props: { children: JSX.Element }) {
  const [width, setWidth] = createSignal(320);
  const [dragging, setDragging] = createSignal(false);
  let startX = 0;
  let startWidth = 0;

  function onMouseDown(e: MouseEvent) {
    e.preventDefault();
    startX = e.clientX;
    startWidth = width();
    setDragging(true);

    const onMouseMove = (e: MouseEvent) => {
      const delta = startX - e.clientX;
      setWidth(Math.max(240, Math.min(600, startWidth + delta)));
    };

    const onMouseUp = () => {
      setDragging(false);
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
    };

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);

    onCleanup(() => {
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
    });
  }

  return (
    <ResizableContainer style={{ width: `${width()}px` }}>
      <ResizeHandle dragging={dragging()} onMouseDown={onMouseDown} />
      {props.children}
    </ResizableContainer>
  );
}

const View = styled("div", {
  base: {
    minHeight: 0,
    height: "100%",
    width: "100%",
    padding: "var(--gap-md)",

    display: "flex",
    flexDirection: "column",
  },
});

const CallArea = styled("div", {
  base: {
    display: "flex",
    flexDirection: "row",
    flexGrow: 1,
    minHeight: 0,
  },
});

const ParticipantSection = styled("div", {
  base: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minWidth: 0,
    minHeight: 0,
    gap: "var(--gap-md)",
  },
});

export const Call = styled("div", {
  base: {
    flexGrow: 1,
    minHeight: 0,
    minWidth: 0,
    overflowY: "auto",
    scrollbarColor: "var(--md-sys-color-primary) transparent",
    scrollbarWidth: "thin",
  },
});

/**
 * Show a grid of participants or a focused view
 */
export function Participants(props: {
  focusedTrackId: string | null;
  onFocus: (id: string | null) => void;
}) {
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );

  const focusedTrack = () => {
    if (!props.focusedTrackId) return null;
    return (
      tracks().find((t) => getTrackReferenceId(t) === props.focusedTrackId) ??
      null
    );
  };

  return (
    <Show
      when={!focusedTrack()}
      fallback={
        <FocusedView
          track={focusedTrack()!}
          onClose={() => props.onFocus(null)}
        />
      }
    >
      <Grid>
        <TrackLoop tracks={tracks}>
          {() => <ParticipantTile onFocus={(id) => props.onFocus(id)} />}
        </TrackLoop>
      </Grid>
    </Show>
  );
}

const ResizableContainer = styled("div", {
  base: {
    flexShrink: 0,
    display: "flex",
    position: "relative",
  },
});

const ResizeHandle = styled("div", {
  base: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: "4px",
    cursor: "col-resize",
    zIndex: 1,
    transition: "background var(--transitions-fast)",

    _hover: {
      background: "var(--md-sys-color-primary)",
    },
  },
  variants: {
    dragging: {
      true: {
        background: "var(--md-sys-color-primary)",
      },
    },
  },
});

export const Grid = styled("div", {
  base: {
    display: "grid",
    gap: "var(--gap-md)",
    padding: "var(--gap-md)",
    gridTemplateColumns: "repeat(auto-fit, minmax(240px, 480px))",
    minHeight: "100%",
    alignContent: "center",
    justifyContent: "center",
  },
});

/**
 * Individual participant tile
 */
function ParticipantTile(props: { onFocus: (id: string) => void }) {
  const track = useTrackRefContext();

  return (
    <Switch fallback={<UserTile onFocus={props.onFocus} />}>
      <Match when={track.source === Track.Source.ScreenShare}>
        <ScreenshareTile onFocus={props.onFocus} />
      </Match>
    </Switch>
  );
}

/**
 * Shown when the track source is a camera or placeholder
 */
function UserTile(props: { onFocus: (id: string) => void }) {
  const participant = useEnsureParticipant();
  const track = useMaybeTrackRefContext();

  const isMuted = useIsMuted({
    participant,
    source: Track.Source.Microphone,
  });

  const isSpeaking = useIsSpeaking(participant);
  const connectionQuality = useConnectionQualityIndicator(participant);

  const isCameraActive = () => {
    const pub = participant.getTrackPublication(Track.Source.Camera);
    return !!pub && !pub.isMuted;
  };
  const isScreenshareActive = () => {
    const pub = participant.getTrackPublication(Track.Source.ScreenShare);
    return !!pub && !pub.isMuted;
  };

  const user = useUser(participant.identity);

  function handleClick() {
    if (track) {
      props.onFocus(getTrackReferenceId(track));
    }
  }

  return (
    <div
      class={tile({
        speaking: isSpeaking(),
      })}
      onClick={handleClick}
      use:floating={{
        userCard: {
          user: user().user!,
          member: user().member,
        },
        contextMenu: () => (
          <UserContextMenu user={user().user!} member={user().member} inVoice />
        ),
      }}
    >
      <Switch
        fallback={
          <AvatarOnly>
            <Avatar
              src={user().avatar}
              fallback={user().username}
              size={48}
              interactive={false}
            />
          </AvatarOnly>
        }
      >
        <Match when={isTrackReference(track)}>
          <VideoTrack
            style={{ "grid-area": "1/1" }}
            trackRef={track as TrackReference}
            manageSubscription={true}
          />
        </Match>
      </Switch>

      <Overlay>
        <OverlayInner>
          <OverflowingText>{user().username}</OverflowingText>
          <div
            style={{
              display: "flex",
              "align-items": "center",
              gap: "var(--gap-sm)",
            }}
          >
            <Show
              when={
                connectionQuality() === ConnectionQuality.Poor ||
                connectionQuality() === ConnectionQuality.Lost
              }
            >
              <Symbol size={16} color="var(--md-sys-color-error)">
                signal_cellular_alt_1_bar
              </Symbol>
            </Show>
            <VoiceStatefulUserIcons
              userId={participant.identity}
              muted={isMuted()}
              camera={isCameraActive()}
              screenshare={isScreenshareActive()}
            />
          </div>
        </OverlayInner>
      </Overlay>
    </div>
  );
}

const AvatarOnly = styled("div", {
  base: {
    gridArea: "1/1",
    display: "grid",
    placeItems: "center",
  },
});

/**
 * Shown when the track source is a screenshare
 */
function ScreenshareTile(props: { onFocus: (id: string) => void }) {
  const participant = useEnsureParticipant();
  const track = useMaybeTrackRefContext();
  const user = useUser(participant.identity);

  const isMuted = useIsMuted({
    participant,
    source: Track.Source.ScreenShareAudio,
  });

  function handleClick() {
    if (track) {
      props.onFocus(getTrackReferenceId(track));
    }
  }

  return (
    <div class={tile() + " group"} onClick={handleClick}>
      <VideoTrack
        style={{ "grid-area": "1/1" }}
        trackRef={track as TrackReference}
        manageSubscription={true}
      />

      <Overlay showOnHover>
        <OverlayInner>
          <OverflowingText>{user().username}</OverflowingText>
          <Show when={isMuted()}>
            <Symbol size={18}>no_sound</Symbol>
          </Show>
        </OverlayInner>
      </Overlay>
    </div>
  );
}

/**
 * Full-size focused view for a single track
 */
function FocusedView(props: {
  track: TrackReferenceOrPlaceholder;
  onClose: () => void;
}) {
  const participant = () => props.track.participant;
  const user = useUser(participant().identity);

  const hasVideo = () => isTrackReference(props.track);

  return (
    <FocusedContainer class="group">
      <Show
        when={hasVideo()}
        fallback={
          <FocusedAvatarFallback>
            <Avatar
              src={user().avatar}
              fallback={user().username}
              size={96}
              interactive={false}
            />
          </FocusedAvatarFallback>
        }
      >
        <VideoTrack
          style={{
            width: "100%",
            height: "100%",
            "object-fit": "contain",
          }}
          trackRef={props.track as TrackReference}
          manageSubscription={true}
        />
      </Show>

      <FocusedOverlay>
        <FocusedOverlayTop>
          <IconButton
            size="sm"
            variant="tonal"
            onPress={props.onClose}
            aria-label="Close focused view"
          >
            <Symbol>close_fullscreen</Symbol>
          </IconButton>
        </FocusedOverlayTop>

        <FocusedOverlayBottom>
          <OverflowingText>{user().username}</OverflowingText>
        </FocusedOverlayBottom>
      </FocusedOverlay>
    </FocusedContainer>
  );
}

const FocusedContainer = styled("div", {
  base: {
    position: "relative",
    width: "100%",
    height: "100%",

    display: "grid",
    placeItems: "center",

    borderRadius: "var(--borderRadius-lg)",
    background: "#0002",
    overflow: "hidden",
  },
});

const FocusedAvatarFallback = styled("div", {
  base: {
    display: "grid",
    placeItems: "center",
    width: "100%",
    height: "100%",
  },
});

const FocusedOverlay = styled("div", {
  base: {
    position: "absolute",
    inset: 0,

    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",

    opacity: 0,
    transition: "var(--transitions-fast) opacity",

    _groupHover: {
      opacity: 1,
    },
  },
});

const FocusedOverlayTop = styled("div", {
  base: {
    display: "flex",
    justifyContent: "flex-end",
    padding: "var(--gap-md)",

    background: "linear-gradient(to bottom, #0006, transparent)",
  },
});

const FocusedOverlayBottom = styled("div", {
  base: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "var(--gap-md) var(--gap-lg)",

    color: "var(--md-sys-color-on-surface)",
    background: "linear-gradient(to top, #0006, transparent)",
  },
});

const tile = cva({
  base: {
    display: "grid",
    aspectRatio: "16/9",
    cursor: "pointer",
    transition: ".3s ease all",
    borderRadius: "var(--borderRadius-lg)",

    color: "var(--md-sys-color-on-surface)",
    background: "#0002",

    overflow: "hidden",
    outlineWidth: "3px",
    outlineStyle: "solid",
    outlineOffset: "-3px",
    outlineColor: "transparent",
  },
  variants: {
    speaking: {
      true: {
        outlineColor: "var(--md-sys-color-primary)",
      },
    },
  },
});

const Overlay = styled("div", {
  base: {
    minWidth: 0,
    gridArea: "1/1",

    padding: "var(--gap-md) var(--gap-lg)",

    opacity: 1,
    display: "flex",
    alignItems: "end",
    flexDirection: "row",

    transition: "var(--transitions-fast) all",
    transitionTimingFunction: "ease",
  },
  variants: {
    showOnHover: {
      true: {
        opacity: 0,

        _groupHover: {
          opacity: 1,
        },
      },
      false: {
        opacity: 1,
      },
    },
  },
  defaultVariants: {
    showOnHover: false,
  },
});

const OverlayInner = styled("div", {
  base: {
    minWidth: 0,

    display: "flex",
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",

    _first: {
      flexGrow: 1,
    },
  },
});
