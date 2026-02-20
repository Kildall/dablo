import { Show, createSignal } from "solid-js";

import { useLingui } from "@lingui-solid/solid/macro";
import { styled } from "styled-system/jsx";

import { useVoice } from "@revolt/rtc";
import { useState } from "@revolt/state";
import { Button, IconButton, showToast } from "@revolt/ui/components/design";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

import {
  isScreenShareSupported,
  isSystemAudioCaptureSupported,
} from "@revolt/rtc/utils";
import { ElectronScreenPicker } from "../ElectronScreenPicker";
import { ScreenShareDialog } from "../ScreenShareDialog";
import { ScreenShareQualityPopover } from "../ScreenShareQualityPopover";

const isElectron =
  typeof window !== "undefined" &&
  "native" in window &&
  typeof (window as any).native.getScreenSources === "function";

export function VoiceCallCardActions(props: {
  size: "xs" | "sm";
  showVoice?: boolean;
  onToggleVoice?: () => void;
  showText?: boolean;
  onToggleText?: () => void;
}) {
  const voice = useVoice();
  const { t } = useLingui();
  const state = useState();
  const [showScreenShareDialog, setShowScreenShareDialog] = createSignal(false);
  const [showElectronPicker, setShowElectronPicker] = createSignal(false);
  const [showQualityPopover, setShowQualityPopover] = createSignal(false);

  return (
    <Actions>
      <Show when={props.size === "xs"}>
        <a href={voice.channel()?.path}>
          <IconButton variant="standard" size={props.size}>
            <Symbol>arrow_top_left</Symbol>
          </IconButton>
        </a>
      </Show>
      <IconButton
        size={props.size}
        variant={voice.microphone() ? "filled" : "tonal"}
        onPress={() => voice.toggleMute()}
        use:floating={{
          tooltip: voice.speakingPermission
            ? undefined
            : {
                placement: "top",
                content: t`Missing permission`,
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
        variant={voice.deafen() || !voice.listenPermission ? "tonal" : "filled"}
        onPress={() => voice.toggleDeafen()}
        use:floating={{
          tooltip: voice.listenPermission
            ? undefined
            : {
                placement: "top",
                content: t`Missing permission`,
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
        variant={voice.video() ? "filled" : "tonal"}
        onPress={async () => {
          const result = await voice.toggleCamera();
          if (!result.success) {
            if (result.error === "permission_denied") {
              showToast(
                t`Camera access was denied. Check your browser permissions.`,
                "error",
              );
            } else if (result.error === "no_device") {
              showToast(t`No camera found on this device.`, "error");
            } else {
              showToast(t`Failed to toggle camera.`, "error");
            }
          }
        }}
        use:floating={{
          tooltip: voice.videoPermission
            ? undefined
            : {
                placement: "top",
                content: t`You don't have permission to share video`,
              },
        }}
        isDisabled={!voice.videoPermission}
        aria-label={voice.video() ? t`Stop camera` : t`Start camera`}
      >
        <Show when={voice.video()} fallback={<Symbol>videocam_off</Symbol>}>
          <Symbol>videocam</Symbol>
        </Show>
      </IconButton>
      <IconButton
        size={props.size}
        variant={voice.screenshare() ? "filled" : "tonal"}
        onPress={() => {
          if (voice.screenshare()) {
            voice.toggleScreenshare();
          } else if (isElectron) {
            setShowElectronPicker(true);
          } else {
            setShowScreenShareDialog(true);
          }
        }}
        use:floating={{
          tooltip: !isScreenShareSupported()
            ? {
                placement: "top",
                content: t`Your browser doesn't support screen sharing`,
              }
            : voice.videoPermission
              ? undefined
              : {
                  placement: "top",
                  content: t`You don't have permission to share video`,
                },
        }}
        isDisabled={!voice.videoPermission || !isScreenShareSupported()}
        aria-label={
          voice.screenshare() ? t`Stop screen sharing` : t`Start screen sharing`
        }
      >
        <Show
          when={voice.screenshare()}
          fallback={<Symbol>screen_share</Symbol>}
        >
          <Symbol>stop_screen_share</Symbol>
        </Show>
      </IconButton>
      <Show when={voice.screenshare()}>
        <IconButton
          size={props.size}
          variant="tonal"
          onPress={() => setShowQualityPopover(true)}
          aria-label={t`Change Quality`}
        >
          <Symbol>tune</Symbol>
        </IconButton>
      </Show>
      <Show when={props.onToggleVoice}>
        <IconButton
          size={props.size}
          variant={props.showVoice ? "filled" : "tonal"}
          onPress={() => props.onToggleVoice?.()}
          aria-label={
            props.showVoice ? t`Hide voice panel` : t`Show voice panel`
          }
        >
          <Symbol>{props.showVoice ? "tv" : "tv_off"}</Symbol>
        </IconButton>
      </Show>
      <Show when={props.onToggleText}>
        <IconButton
          size={props.size}
          variant={props.showText ? "filled" : "tonal"}
          onPress={() => props.onToggleText?.()}
          aria-label={props.showText ? t`Hide text chat` : t`Show text chat`}
        >
          <Symbol>{props.showText ? "chat" : "speaker_notes_off"}</Symbol>
        </IconButton>
      </Show>
      <Button
        size={props.size}
        variant="_error"
        onPress={() => voice.disconnect()}
      >
        <Symbol>call_end</Symbol>
      </Button>

      <ScreenShareDialog
        show={showScreenShareDialog()}
        onClose={() => setShowScreenShareDialog(false)}
        onConfirm={async ({ audio, resolution, frameRate }) => {
          setShowScreenShareDialog(false);
          state.voice.screenShareResolution = resolution;
          state.voice.screenShareFrameRate = frameRate;
          const result = await voice.toggleScreenshare({
            audio,
            resolution,
            frameRate,
          });
          if (!result.success) {
            if (result.error === "permission_denied") {
              showToast(t`Screen sharing was cancelled or denied.`, "error");
            } else {
              showToast(t`Failed to start screen sharing.`, "error");
            }
          }
        }}
        audioSupported={isSystemAudioCaptureSupported()}
        defaultResolution={state.voice.screenShareResolution}
        defaultFrameRate={state.voice.screenShareFrameRate}
      />

      <Show when={isElectron}>
        <ElectronScreenPicker
          show={showElectronPicker()}
          onClose={() => setShowElectronPicker(false)}
          onSelect={async (sourceId, { audio, resolution, frameRate }) => {
            setShowElectronPicker(false);
            state.voice.screenShareResolution = resolution;
            state.voice.screenShareFrameRate = frameRate;
            await window.native?.selectScreenSource?.(sourceId);
            voice.setLastElectronSourceId(sourceId);
            const result = await voice.toggleScreenshare({
              audio,
              resolution,
              frameRate,
            });
            if (!result.success) {
              showToast(t`Failed to start screen sharing.`, "error");
            }
          }}
          defaultResolution={state.voice.screenShareResolution}
          defaultFrameRate={state.voice.screenShareFrameRate}
        />
      </Show>
      <ScreenShareQualityPopover
        show={showQualityPopover()}
        onClose={() => setShowQualityPopover(false)}
        onConfirm={async ({ resolution, frameRate }) => {
          setShowQualityPopover(false);
          state.voice.screenShareResolution = resolution;
          state.voice.screenShareFrameRate = frameRate;
          const result = await voice.restartScreenshare({
            resolution,
            frameRate,
          });
          if (!result.success) {
            if (isElectron) {
              setShowElectronPicker(true);
            } else {
              showToast(t`Failed to change screen share quality.`, "error");
            }
          }
        }}
        defaultResolution={state.voice.screenShareResolution}
        defaultFrameRate={state.voice.screenShareFrameRate}
        showBrowserWarning={!isElectron}
      />
    </Actions>
  );
}

const Actions = styled("div", {
  base: {
    flexShrink: 0,
    gap: "var(--gap-md)",
    padding: "var(--gap-md)",

    display: "flex",
    width: "fit-content",
    justifyContent: "center",
    alignSelf: "center",

    borderRadius: "var(--borderRadius-full)",
    background: "var(--md-sys-color-surface-container)",
  },
});
