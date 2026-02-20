import { For, Show, createEffect, createSignal } from "solid-js";

import { Trans, useLingui } from "@lingui-solid/solid/macro";

import {
  type ScreenShareFrameRate,
  type ScreenShareResolution,
  getAvailableResolutions,
} from "@revolt/rtc";

import { Button, Dialog } from "@revolt/ui/components/design";
import { Symbol } from "@revolt/ui/components/utils/Symbol";
import { Row } from "../../layout";

interface ScreenShareDialogProps {
  show: boolean;
  onClose: () => void;
  onConfirm: (options: {
    audio: boolean;
    resolution: ScreenShareResolution;
    frameRate: ScreenShareFrameRate;
  }) => void;
  audioSupported: boolean;
  defaultResolution: ScreenShareResolution;
  defaultFrameRate: ScreenShareFrameRate;
}

export function ScreenShareDialog(props: ScreenShareDialogProps) {
  const { t } = useLingui();
  const [shareAudio, setShareAudio] = createSignal(false);

  const availableResolutions = getAvailableResolutions(window.screen.height);

  const [resolution, setResolution] = createSignal<ScreenShareResolution>(
    availableResolutions.includes(props.defaultResolution)
      ? props.defaultResolution
      : "source",
  );
  const [frameRate, setFrameRate] = createSignal<ScreenShareFrameRate>(
    props.defaultFrameRate,
  );

  createEffect(() => {
    if (props.show) {
      setResolution(
        availableResolutions.includes(props.defaultResolution)
          ? props.defaultResolution
          : "source",
      );
      setFrameRate(props.defaultFrameRate);
    }
  });

  return (
    <Dialog
      show={props.show}
      onClose={props.onClose}
      icon={<Symbol size={24}>screen_share</Symbol>}
      title={<Trans>Share your screen</Trans>}
      actions={[
        { text: <Trans>Cancel</Trans>, onClick: props.onClose },
        {
          text: <Trans>Share</Trans>,
          onClick: () => {
            props.onConfirm({
              audio: shareAudio(),
              resolution: resolution(),
              frameRate: frameRate(),
            });
          },
        },
      ]}
    >
      <label
        style={{
          display: "block",
          "font-size": "0.85em",
          "margin-bottom": "4px",
          opacity: 0.7,
        }}
      >
        <Trans>Resolution</Trans>
      </label>
      <Row justify="stretch" gap="none">
        <For each={availableResolutions}>
          {(res, i) => (
            <Button
              size="xs"
              group={
                i() === 0
                  ? "connected-start"
                  : i() === availableResolutions.length - 1
                    ? "connected-end"
                    : "connected"
              }
              groupActive={resolution() === res}
              onPress={() => setResolution(res)}
            >
              {res === "source" ? t`Source` : res === "4k" ? "4K" : res}
            </Button>
          )}
        </For>
      </Row>

      <label
        style={{
          display: "block",
          "font-size": "0.85em",
          "margin-bottom": "4px",
          "margin-top": "12px",
          opacity: 0.7,
        }}
      >
        <Trans>Frame Rate</Trans>
      </label>
      <Row justify="stretch" gap="none">
        <Button
          size="xs"
          group="connected-start"
          groupActive={frameRate() === 5}
          onPress={() => setFrameRate(5)}
        >
          {t`${5} fps`}
        </Button>
        <Button
          size="xs"
          group="connected"
          groupActive={frameRate() === 15}
          onPress={() => setFrameRate(15)}
        >
          {t`${15} fps`}
        </Button>
        <Button
          size="xs"
          group="connected"
          groupActive={frameRate() === 30}
          onPress={() => setFrameRate(30)}
        >
          {t`${30} fps`}
        </Button>
        <Button
          size="xs"
          group="connected-end"
          groupActive={frameRate() === 60}
          onPress={() => setFrameRate(60)}
        >
          {t`${60} fps`}
        </Button>
      </Row>

      <p
        style={{
          "font-size": "0.8em",
          "margin-top": "8px",
          "margin-bottom": "12px",
          opacity: 0.6,
        }}
      >
        <Trans>Higher settings use more bandwidth</Trans>
      </p>
      <Show when={props.audioSupported}>
        <label
          style={{
            display: "flex",
            "align-items": "center",
            gap: "8px",
          }}
        >
          <input
            type="checkbox"
            checked={shareAudio()}
            onChange={(e) => setShareAudio(e.currentTarget.checked)}
          />
          <Trans>Share system audio</Trans>
        </label>
        <p
          style={{
            "font-size": "0.85em",
            "margin-top": "4px",
            opacity: 0.7,
          }}
        >
          <Trans>
            System audio sharing may not be available on all platforms.
          </Trans>
        </p>
      </Show>
    </Dialog>
  );
}
