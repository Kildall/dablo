import { For, Show, createEffect, createSignal } from "solid-js";

import { Trans, useLingui } from "@lingui-solid/solid/macro";

import {
  type ScreenShareFrameRate,
  type ScreenShareResolution,
  getAvailableResolutions,
} from "@revolt/rtc";

import { Dialog } from "@revolt/ui/components/design";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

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
        availableResolutions.includes(props.defaultResolution) ? props.defaultResolution : "source"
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
      <div style={{ display: "flex", gap: "12px", "margin-bottom": "12px" }}>
        <div style={{ flex: 1 }}>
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
          <select
            value={resolution()}
            onChange={(e) =>
              setResolution(e.currentTarget.value as ScreenShareResolution)
            }
            style={{
              width: "100%",
              padding: "6px 8px",
              "border-radius": "6px",
              border: "1px solid var(--md-sys-color-outline)",
              background: "var(--md-sys-color-surface-container)",
              color: "var(--md-sys-color-on-surface)",
            }}
          >
            <For each={availableResolutions}>
              {(res) => (
                <option value={res}>
                  {res === "source" ? t`Source` : res === "4k" ? "4K" : res}
                </option>
              )}
            </For>
          </select>
        </div>
        <div style={{ flex: 1 }}>
          <label
            style={{
              display: "block",
              "font-size": "0.85em",
              "margin-bottom": "4px",
              opacity: 0.7,
            }}
          >
            <Trans>Frame Rate</Trans>
          </label>
          <select
            value={frameRate()}
            onChange={(e) =>
              setFrameRate(Number(e.currentTarget.value) as ScreenShareFrameRate)
            }
            style={{
              width: "100%",
              padding: "6px 8px",
              "border-radius": "6px",
              border: "1px solid var(--md-sys-color-outline)",
              background: "var(--md-sys-color-surface-container)",
              color: "var(--md-sys-color-on-surface)",
            }}
          >
            <For each={[5, 15, 30, 60] as ScreenShareFrameRate[]}>
              {(fps) => <option value={fps}>{t`${fps} fps`}</option>}
            </For>
          </select>
        </div>
      </div>
      <p
        style={{
          "font-size": "0.8em",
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
