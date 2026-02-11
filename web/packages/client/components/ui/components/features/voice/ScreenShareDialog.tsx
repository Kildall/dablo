import { Show, createSignal } from "solid-js";

import { Trans, useLingui } from "@lingui-solid/solid/macro";

import { Dialog } from "@revolt/ui/components/design";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

interface ScreenShareDialogProps {
  show: boolean;
  onClose: () => void;
  onConfirm: (options: { audio: boolean }) => void;
  audioSupported: boolean;
}

export function ScreenShareDialog(props: ScreenShareDialogProps) {
  const { t } = useLingui();
  const [shareAudio, setShareAudio] = createSignal(false);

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
            props.onConfirm({ audio: shareAudio() });
          },
        },
      ]}
    >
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
