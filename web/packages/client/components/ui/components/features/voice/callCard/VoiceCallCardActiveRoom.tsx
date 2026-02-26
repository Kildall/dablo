import {
  Match,
  Show,
  Switch,
  createEffect,
  createSignal,
  onCleanup,
} from "solid-js";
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
import { InRoom } from "@revolt/rtc";
import { useState } from "@revolt/state";
import { Avatar, IconButton, Slider } from "@revolt/ui/components/design";
import { OverflowingText } from "@revolt/ui/components/utils";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

import { VoiceStatefulUserIcons } from "../VoiceStatefulUserIcons";

import { useLingui } from "@lingui-solid/solid/macro";

import { VoiceCallCardActions } from "./VoiceCallCardActions";
import { VoiceCallCardStatus } from "./VoiceCallCardStatus";

/**
 * Call card (active)
 */
export function VoiceCallCardActiveRoom() {
  const [focusedTrackId, setFocusedTrackId] = createSignal<string | null>(null);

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
          <VoiceCallCardActions size="sm" />
        </ParticipantSection>
      </CallArea>
    </View>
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
    flex: 1,
    minHeight: 0,
  },
});

const ParticipantSection = styled("div", {
  base: {
    display: "flex",
    flexDirection: "column",
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    gap: "var(--gap-md)",
  },
});

export const Call = styled("div", {
  base: {
    flex: 1,
    minHeight: 0,
    minWidth: 0,
    overflow: "hidden",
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

  // Container measurement for grid layout
  let measureRef!: HTMLDivElement;
  const [containerSize, setContainerSize] = createSignal({
    width: 0,
    height: 0,
  });

  createEffect(() => {
    const el = measureRef;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      setContainerSize({ width, height });
    });
    observer.observe(el);
    onCleanup(() => observer.disconnect());
  });

  /**
   * Calculate optimal grid layout to fit all participants.
   * Finds the column count that maximizes tile area while showing all participants.
   */
  const gridLayout = (): {
    columns: number;
    rows: number;
    tileWidth: number;
    tileHeight: number;
    hideOverlay: boolean;
    compact: boolean;
  } | null => {
    const { width, height } = containerSize();
    const participantCount = tracks().length;
    if (width === 0 || height === 0 || participantCount === 0) {
      return null;
    }

    const OVERLAY_HEIGHT_THRESHOLD = 120;
    const COMPACT_WIDTH_THRESHOLD = 100;
    const COMPACT_HEIGHT_THRESHOLD = 80;
    const MAX_TILE_WIDTH = 480;
    const gap = 8;
    const padding = 8;
    const availWidth = width - padding * 2;
    const availHeight = height - padding * 2;

    let bestCols = 1;
    let bestTileArea = 0;

    for (let cols = 1; cols <= participantCount; cols++) {
      let tileWidth = (availWidth - (cols - 1) * gap) / cols;
      if (tileWidth <= 0) break;

      tileWidth = Math.min(tileWidth, MAX_TILE_WIDTH);

      const rows = Math.ceil(participantCount / cols);
      const tileHeight = tileWidth * (9 / 16);
      const totalGridHeight = rows * tileHeight + (rows - 1) * gap;

      let effectiveTileWidth = tileWidth;
      let effectiveTileHeight = tileHeight;

      if (totalGridHeight > availHeight) {
        const scale = availHeight / totalGridHeight;
        effectiveTileWidth = tileWidth * scale;
        effectiveTileHeight = tileHeight * scale;
      }

      const tileArea = effectiveTileWidth * effectiveTileHeight;

      if (tileArea > bestTileArea) {
        bestTileArea = tileArea;
        bestCols = cols;
      }
    }

    let finalTileWidth = (availWidth - (bestCols - 1) * gap) / bestCols;
    finalTileWidth = Math.min(finalTileWidth, MAX_TILE_WIDTH);
    const finalRows = Math.ceil(participantCount / bestCols);
    const finalTileHeight = finalTileWidth * (9 / 16);
    const totalHeight = finalRows * finalTileHeight + (finalRows - 1) * gap;

    let tw = finalTileWidth;
    let th = finalTileHeight;
    if (totalHeight > availHeight) {
      const scale = availHeight / totalHeight;
      tw = finalTileWidth * scale;
      th = finalTileHeight * scale;
    }

    const hideOverlay = th < OVERLAY_HEIGHT_THRESHOLD;
    const compact =
      tw < COMPACT_WIDTH_THRESHOLD || th < COMPACT_HEIGHT_THRESHOLD;

    return {
      columns: bestCols,
      rows: finalRows,
      tileWidth: tw,
      tileHeight: th,
      hideOverlay,
      compact,
    };
  };

  return (
    <div
      ref={measureRef}
      style={{ width: "100%", height: "100%", overflow: "hidden" }}
    >
      <Show
        when={!focusedTrack()}
        fallback={
          <FocusedView
            track={focusedTrack()!}
            onClose={() => props.onFocus(null)}
          />
        }
      >
        <Grid
          style={{
            ...(gridLayout()
              ? {
                  "grid-template-columns": `repeat(${gridLayout()!.columns}, ${gridLayout()!.tileWidth}px)`,
                  "grid-template-rows": `repeat(${gridLayout()!.rows}, ${gridLayout()!.tileHeight}px)`,
                }
              : {}),
            "min-height": "unset",
          }}
        >
          <TrackLoop tracks={tracks}>
            {() => (
              <ParticipantTile
                onFocus={(id) => props.onFocus(id)}
                compact={gridLayout()?.compact ?? false}
                hideOverlay={gridLayout()?.hideOverlay ?? false}
              />
            )}
          </TrackLoop>
        </Grid>
      </Show>
    </div>
  );
}

export const Grid = styled("div", {
  base: {
    display: "grid",
    gap: "var(--gap-md)",
    padding: "var(--gap-md)",
    height: "100%",
    alignContent: "center",
    alignItems: "center",
    justifyContent: "center",
    justifyItems: "center",
  },
});

/**
 * Individual participant tile
 */
function ParticipantTile(props: {
  onFocus: (id: string) => void;
  compact?: boolean;
  hideOverlay?: boolean;
}) {
  const track = useTrackRefContext();

  return (
    <Switch
      fallback={
        <UserTile
          onFocus={props.onFocus}
          compact={props.compact}
          hideOverlay={props.hideOverlay}
        />
      }
    >
      <Match when={track.source === Track.Source.ScreenShare}>
        <ScreenshareTile
          onFocus={props.onFocus}
          compact={props.compact}
          hideOverlay={props.hideOverlay}
        />
      </Match>
    </Switch>
  );
}

/**
 * Shown when the track source is a camera or placeholder
 */
function UserTile(props: {
  onFocus: (id: string) => void;
  compact?: boolean;
  hideOverlay?: boolean;
}) {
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
        compact: props.compact,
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
              size={props.compact ? 32 : 48}
              interactive={false}
            />
          </AvatarOnly>
        }
      >
        <Match when={isTrackReference(track) && isCameraActive()}>
          <VideoTrack
            style={{ "grid-area": "1/1" }}
            trackRef={track as TrackReference}
            manageSubscription={true}
          />
        </Match>
      </Switch>

      <Show when={!props.hideOverlay}>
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
      </Show>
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
function ScreenshareTile(props: {
  onFocus: (id: string) => void;
  compact?: boolean;
  hideOverlay?: boolean;
}) {
  const participant = useEnsureParticipant();
  const track = useMaybeTrackRefContext();
  const user = useUser(participant.identity);
  const isSpeaking = useIsSpeaking(participant);
  const connectionQuality = useConnectionQualityIndicator(participant);

  const [overlayVisible, setOverlayVisible] = createSignal(false);
  const [dragging, setDragging] = createSignal(false);
  let hideTimer: ReturnType<typeof setTimeout> | undefined;

  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (!dragging()) setOverlayVisible(false);
    }, 200);
  }

  function cancelHide() {
    clearTimeout(hideTimer);
    setOverlayVisible(true);
  }

  onCleanup(() => clearTimeout(hideTimer));

  function handleClick() {
    if (track) {
      props.onFocus(getTrackReferenceId(track));
    }
  }

  return (
    <div
      class={tile({ speaking: isSpeaking(), compact: props.compact })}
      onClick={handleClick}
      onMouseEnter={cancelHide}
      onMouseLeave={scheduleHide}
      onFocusIn={cancelHide}
      onFocusOut={scheduleHide}
      use:floating={{
        contextMenu: () => (
          <UserContextMenu user={user().user!} member={user().member} inVoice />
        ),
      }}
    >
      <VideoTrack
        style={{ "grid-area": "1/1" }}
        trackRef={track as TrackReference}
        manageSubscription={true}
      />

      <Show when={!props.hideOverlay}>
        <Overlay
          style={{
            opacity: overlayVisible() ? 1 : 0,
            "pointer-events": overlayVisible() ? "auto" : "none",
          }}
          {...({ inert: !overlayVisible() || undefined } as any)}
        >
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
              <Show when={!participant.isLocal}>
                <ScreenShareAudioControls
                  userId={participant.identity}
                  onDragStart={() => {
                    setDragging(true);
                    clearTimeout(hideTimer);
                  }}
                  onDragEnd={() => {
                    setDragging(false);
                    scheduleHide();
                  }}
                />
              </Show>
            </div>
          </OverlayInner>
        </Overlay>
      </Show>
    </div>
  );
}

/**
 * Returns the correct speaker icon name based on mute state and volume level.
 * Muted state takes priority regardless of volume.
 * volume > 1.0 (>100%) shows two-wave icon; 0-1.0 shows one-wave icon.
 */
function speakerIcon(volume: number, muted: boolean): string {
  if (muted) return "volume_off";
  if (volume > 1.0) return "volume_up";
  return "volume_down";
}

const SliderWrapper = styled("div", {
  base: {
    transition: "var(--transitions-medium) all",
    width: "80px",
    minWidth: 0,
  },
  variants: {
    collapsed: {
      true: {
        opacity: 0,
        width: 0,
        overflow: "clip",
      },
      false: {
        opacity: 1,
        width: "80px",
        overflow: "visible",
      },
    },
  },
  defaultVariants: {
    collapsed: false,
  },
});

/**
 * Volume slider and mute toggle for a screen share tile.
 * Reads and writes per-user screen share volume/mute from the Voice store.
 */
function ScreenShareAudioControls(props: {
  userId: string;
  onDragStart?: () => void;
  onDragEnd?: () => void;
}) {
  const { t } = useLingui();
  const state = useState();

  function handleSliderPointerDown() {
    props.onDragStart?.();

    function handleGlobalPointerUp() {
      props.onDragEnd?.();
      document.removeEventListener("pointerup", handleGlobalPointerUp);
    }
    document.addEventListener("pointerup", handleGlobalPointerUp);
  }

  return (
    <div
      style={{
        display: "flex",
        "align-items": "center",
        gap: "var(--gap-xs)",
        "flex-shrink": "0",
      }}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <IconButton
        size="xs"
        variant="standard"
        onPress={() => {
          state.voice.setScreenShareMuted(
            props.userId,
            !state.voice.getScreenShareMuted(props.userId),
          );
        }}
        aria-label={
          state.voice.getScreenShareMuted(props.userId)
            ? t`Unmute screen share`
            : t`Mute screen share`
        }
        use:floating={{
          tooltip: {
            placement: "top",
            content: state.voice.getScreenShareMuted(props.userId)
              ? t`Unmute screen share`
              : t`Mute screen share`,
          },
        }}
      >
        <Symbol size={18}>
          {speakerIcon(
            state.voice.getScreenShareVolume(props.userId),
            state.voice.getScreenShareMuted(props.userId),
          )}
        </Symbol>
      </IconButton>

      <SliderWrapper
        collapsed={state.voice.getScreenShareMuted(props.userId)}
        onDblClick={(e: MouseEvent) => {
          e.stopPropagation();
          state.voice.resetScreenShareVolume(props.userId);
        }}
        onPointerDown={handleSliderPointerDown}
      >
        <Slider
          min={0}
          max={2}
          step={0.01}
          value={state.voice.getScreenShareVolume(props.userId)}
          onInput={(e) => {
            state.voice.setScreenShareVolume(
              props.userId,
              e.currentTarget.value,
            );
          }}
          labelFormatter={(label) => Math.round(label * 100) + "%"}
        />
      </SliderWrapper>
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
  const { t } = useLingui();
  const participant = () => props.track.participant;
  const user = useUser(participant().identity);

  const hasVideo = () => {
    if (!isTrackReference(props.track)) return false;
    if (props.track.source === Track.Source.Camera) {
      const pub = participant().getTrackPublication(Track.Source.Camera);
      return !!pub && !pub.isMuted;
    }
    return true;
  };
  const isScreenshare = () => props.track.source === Track.Source.ScreenShare;

  let containerRef!: HTMLDivElement;

  function handleFullscreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      containerRef.requestFullscreen();
    }
  }

  return (
    <FocusedContainer ref={containerRef} onClick={props.onClose}>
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

      <Show when={isScreenshare()}>
        <FocusedActions onClick={(e: MouseEvent) => e.stopPropagation()}>
          <Show when={!participant().isLocal}>
            <ScreenShareAudioControls userId={participant().identity} />
          </Show>
          <IconButton
            size="sm"
            variant="tonal"
            onPress={handleFullscreen}
            aria-label={t`Toggle fullscreen`}
          >
            <Symbol>fullscreen</Symbol>
          </IconButton>
        </FocusedActions>
      </Show>
    </FocusedContainer>
  );
}

const FocusedContainer = styled("div", {
  base: {
    position: "relative",
    width: "100%",
    height: "100%",
    cursor: "pointer",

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

const FocusedActions = styled("div", {
  base: {
    position: "absolute",
    bottom: 0,
    right: 0,
    padding: "var(--gap-md)",
    display: "flex",
    alignItems: "center",
    gap: "var(--gap-sm)",
  },
});

const tile = cva({
  base: {
    display: "grid",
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
    minHeight: 0,
    minWidth: 0,
    width: "100%",
    height: "100%",
  },
  variants: {
    speaking: {
      true: {
        outlineColor: "var(--md-sys-color-primary)",
      },
    },
    compact: {
      true: {
        aspectRatio: "1/1",
        width: "auto",
        height: "100%",
        maxWidth: "100%",
        justifySelf: "center",
        borderRadius: "var(--borderRadius-full)",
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
