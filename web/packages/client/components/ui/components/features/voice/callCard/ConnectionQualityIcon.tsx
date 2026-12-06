import { Show } from "solid-js";
import { useConnectionQualityIndicator } from "solid-livekit-components";

import { useLingui } from "@lingui/solid/macro";
import { ConnectionQuality, Participant } from "livekit-client";

import { Symbol } from "@revolt/ui/components/utils/Symbol";

/**
 * Warning on a call tile while the participant's connection is poor or lost
 */
export function ConnectionQualityIcon(props: { participant: Participant }) {
  const { t } = useLingui();

  // tiles are created per participant, so it never changes for this instance
  const quality = useConnectionQualityIndicator(props.participant);

  const isPoor = () =>
    quality() === ConnectionQuality.Poor ||
    quality() === ConnectionQuality.Lost;

  return (
    <Show when={isPoor()}>
      <span
        role="img"
        use:floating={{
          tooltip: {
            placement: "top",
            content: t`Poor connection`,
          },
        }}
      >
        <Symbol size={18} color="var(--md-sys-color-error)">
          signal_cellular_connected_no_internet_0_bar
        </Symbol>
      </span>
    </Show>
  );
}
