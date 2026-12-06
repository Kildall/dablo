import { useLingui } from "@lingui/solid/macro";
import { styled } from "styled-system/jsx";

import { useState } from "@revolt/state";
import { IconButton, Slider } from "@revolt/ui/components/design";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

/**
 * Mute toggle and volume slider for someone else's screen share, shown on
 * its tile
 */
export function ScreenShareAudioControls(props: { userId: string }) {
  const state = useState();
  const { t } = useLingui();

  const muted = () => state.voice.getScreenShareMuted(props.userId);
  const volume = () => state.voice.getScreenShareVolume(props.userId);

  const buttonLabel = () =>
    muted() ? t`Unmute screen share` : t`Mute screen share`;

  const toggleMuted = () =>
    state.voice.setScreenShareMuted(props.userId, !muted());

  // using the controls must not toggle the tile's focus or drag the card
  return (
    <Controls
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <IconButton
        size="xs"
        variant="standard"
        onPress={toggleMuted}
        use:floating={{
          tooltip: {
            placement: "top",
            content: buttonLabel(),
          },
        }}
      >
        <Symbol size={18}>{speakerSymbol(volume(), muted())}</Symbol>
      </IconButton>
      <SliderSlot collapsed={muted()}>
        <Slider
          min={0}
          max={3}
          step={0.1}
          value={volume()}
          onInput={(event) =>
            state.voice.setScreenShareVolume(
              props.userId,
              event.currentTarget.value,
            )
          }
          labelFormatter={(label) => (label * 100).toFixed(0) + "%"}
        />
      </SliderSlot>
    </Controls>
  );
}

/**
 * Speaker symbol for the volume, muted taking priority
 */
function speakerSymbol(volume: number, muted: boolean) {
  if (muted) return "volume_off";
  if (volume > 1) return "volume_up";
  return "volume_down";
}

const Controls = styled("div", {
  base: {
    display: "flex",
    alignItems: "center",
    gap: "var(--gap-xs)",
    flexShrink: 0,
  },
});

const SliderSlot = styled("div", {
  base: {
    width: "80px",
    minWidth: 0,
    // mdui-slider's range input reaches 20px past each side of its track,
    // and its handle 10px: keep both clear of the mute button
    marginInlineStart: "20px",
    transition: "var(--transitions-medium) all",
  },
  variants: {
    collapsed: {
      true: {
        width: 0,
        marginInlineStart: 0,
        opacity: 0,
        overflow: "clip",
        visibility: "hidden",
      },
    },
  },
});
