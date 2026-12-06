import { useNavigate } from "@solidjs/router";
import { Show } from "solid-js";

import { useLingui } from "@lingui/solid/macro";
import { styled } from "styled-system/jsx";

import { useInstance } from "@revolt/instance";
import { useVoice } from "@revolt/rtc";
import { isScreenShareSupported } from "@revolt/rtc/support";
import { useState } from "@revolt/state";
import { Button, IconButton, useSnackbar } from "@revolt/ui/components/design";
import { PanelToggleButtons } from "@revolt/ui/components/features/voice/split/PanelToggleButtons";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

import { ChangeQualityButton } from "./ChangeQualityButton";

export function VoiceCallCardActions(props: { size: "xs" | "sm" }) {
  const voice = useVoice();
  const state = useState();
  const navigate = useNavigate();
  const { t } = useLingui();
  const { limits } = useInstance();
  const snackbar = useSnackbar();

  async function toggleCamera() {
    const result = await voice.toggleCamera();
    if (result.success) return;

    snackbar.show({
      message:
        result.error === "permission_denied"
          ? t`Camera access was denied. Check your browser permissions.`
          : result.error === "no_device"
            ? t`No camera found on this device.`
            : t`Could not toggle the camera.`,
    });
  }

  return (
    <Actions>
      <Show when={props.size === "xs"}>
        <IconButton
          variant="standard"
          size={props.size}
          onPress={() => {
            navigate(voice.channel()?.path ?? "");
            state.appDrawer()?.setShown(true);
          }}
          use:floating={{
            tooltip: {
              placement: "top",
              content: t`Return to voice channel`,
            },
          }}
        >
          <Symbol>arrow_top_left</Symbol>
        </IconButton>
      </Show>
      <Show when={props.size !== "xs" && voice.layout() === "collapsed"}>
        <IconButton
          variant="standard"
          size={props.size}
          onPress={() => voice.toggleLayout("collapsed")}
          use:floating={{
            tooltip: {
              placement: "top",
              content: t`Restore call window`,
            },
          }}
        >
          <Symbol>unfold_more</Symbol>
        </IconButton>
      </Show>
      <IconButton
        size={props.size}
        variant="filled"
        selected={voice.microphone()}
        onPress={() => voice.toggleMute()}
        use:floating={{
          tooltip: {
            placement: "top",
            content: voice.speakingPermission
              ? voice.microphone()
                ? t`Mute`
                : t`Unmute`
              : t`Missing permission`,
          },
        }}
        isDisabled={!voice.speakingPermission}
      >
        <Show when={voice.microphone()} fallback={<Symbol>mic_off</Symbol>}>
          <Symbol>mic</Symbol>
        </Show>
      </IconButton>
      <IconButton
        size={props.size}
        variant="filled"
        selected={voice.deafen() || !voice.listenPermission}
        onPress={() => voice.toggleDeafen()}
        use:floating={{
          tooltip: {
            placement: "top",
            content: voice.listenPermission
              ? voice.deafen()
                ? t`Undeafen`
                : t`Deafen`
              : t`Missing permission`,
          },
        }}
        isDisabled={!voice.listenPermission}
      >
        <Show
          when={voice.deafen() || !voice.listenPermission}
          fallback={<Symbol>headset</Symbol>}
        >
          <Symbol>headset_off</Symbol>
        </Show>
      </IconButton>
      <IconButton
        size={props.size}
        selected={limits().video && voice.video()}
        variant="filled"
        onPress={() => {
          if (limits().video) toggleCamera();
        }}
        use:floating={{
          tooltip: {
            placement: "top",
            content: limits().video
              ? voice.videoPermission
                ? voice.video()
                  ? t`Stop camera`
                  : t`Start camera`
                : t`You don't have permission to share video`
              : t`Coming soon! 👀`,
          },
        }}
        isDisabled={!limits().video || !voice.videoPermission}
      >
        <Show when={voice.video()} fallback={<Symbol>videocam_off</Symbol>}>
          <Symbol>videocam</Symbol>
        </Show>
      </IconButton>
      <IconButton
        size={props.size}
        variant="filled"
        selected={limits().video && voice.screenshare()}
        onPress={() => {
          if (limits().video) voice.toggleScreenshare();
        }}
        use:floating={{
          tooltip: {
            placement: "top",
            content: limits().video
              ? isScreenShareSupported()
                ? voice.screenshare()
                  ? t`Stop sharing`
                  : t`Share screen`
                : t`Your browser doesn't support screen sharing`
              : t`Coming soon! 👀`,
          },
        }}
        isDisabled={!limits().video || !isScreenShareSupported()}
      >
        <Show
          when={!limits().video || voice.screenshare()}
          fallback={<Symbol>stop_screen_share</Symbol>}
        >
          <Symbol>screen_share</Symbol>
        </Show>
      </IconButton>
      <ChangeQualityButton size={props.size} />
      <PanelToggleButtons size={props.size} />
      <Button
        size={props.size}
        variant="_error"
        onPress={() => voice.disconnect()}
        use:floating={{
          tooltip: {
            placement: "top",
            content: t`End call`,
          },
        }}
      >
        <Symbol>call_end</Symbol>
      </Button>
    </Actions>
  );
}

const Actions = styled("div", {
  base: {
    flexShrink: 0,
    gap: "var(--gap-md)",
    padding: "var(--gap-md)",
    zIndex: 2,

    display: "flex",
    width: "fit-content",
    justifyContent: "center",
    alignSelf: "center",

    borderRadius: "var(--borderRadius-full)",
    background: "var(--md-sys-color-surface-container-low)",
  },
});
