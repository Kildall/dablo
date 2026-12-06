import { Show } from "solid-js";

import { useLingui } from "@lingui/solid/macro";

import { useModals } from "@revolt/modal";
import { useVoice } from "@revolt/rtc";
import { useState } from "@revolt/state";
import { IconButton, useSnackbar } from "@revolt/ui/components/design";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

/**
 * Change the quality of the screen share in progress, shown while sharing
 */
export function ChangeQualityButton(props: { size: "xs" | "sm" }) {
  const voice = useVoice();
  const state = useState();
  const { openModal } = useModals();
  const snackbar = useSnackbar();
  const { t } = useLingui();

  function open() {
    const qualities = voice.getEnabledScreenShareQualities();

    openModal({
      type: "screen_share_quality",
      qualities: Object.values(qualities)
        .filter((quality) => quality !== undefined)
        .map(({ name, fullName }) => ({ name, fullName })),
      current: voice.activeScreenShareQuality() ?? "low",
      frameRate: state.voice.screenShareFrameRate,
      callback: async (name, frameRate) => {
        if (!(await voice.changeScreenShareQuality(name, frameRate)))
          snackbar.show({ message: t`Could not change quality` });
      },
    });
  }

  return (
    <Show when={voice.screenshare()}>
      <IconButton
        size={props.size}
        variant="filled"
        selected={false}
        onPress={open}
        use:floating={{
          tooltip: {
            placement: "top",
            content: t`Change quality`,
          },
        }}
      >
        <Symbol>tune</Symbol>
      </IconButton>
    </Show>
  );
}
