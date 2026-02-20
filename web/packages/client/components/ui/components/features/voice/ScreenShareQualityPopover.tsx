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

interface ScreenShareQualityPopoverProps {
  show: boolean;
  onClose: () => void;
  onConfirm: (options: {
    resolution: ScreenShareResolution;
    frameRate: ScreenShareFrameRate;
  }) => void;
  defaultResolution: ScreenShareResolution;
  defaultFrameRate: ScreenShareFrameRate;
  showBrowserWarning: boolean;
}

export function ScreenShareQualityPopover(
  props: ScreenShareQualityPopoverProps,
) {
  const { t } = useLingui();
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
      icon={<Symbol size={24}>tune</Symbol>}
      title={<Trans>Change Quality</Trans>}
      actions={[
        { text: <Trans>Cancel</Trans>, onClick: props.onClose },
        {
          text: <Trans>Change Quality</Trans>,
          onClick: () => {
            props.onConfirm({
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
          "margin-bottom": "8px",
          opacity: 0.6,
        }}
      >
        <Trans>Higher settings use more bandwidth</Trans>
      </p>
      <Show when={props.showBrowserWarning}>
        <p
          style={{
            "font-size": "0.85em",
            padding: "8px",
            "border-radius": "6px",
            background: "var(--md-sys-color-error-container)",
            color: "var(--md-sys-color-on-error-container)",
          }}
        >
          <Trans>
            Screen share will restart. You may need to re-select your screen.
          </Trans>
        </p>
      </Show>
    </Dialog>
  );
}
