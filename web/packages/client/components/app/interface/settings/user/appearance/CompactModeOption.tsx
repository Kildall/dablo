import { Trans } from "@lingui/solid/macro";

import { useState } from "@revolt/state";
import { Checkbox } from "@revolt/ui";

/**
 * Toggle for compact message display
 */
export function CompactModeOption() {
  const state = useState();

  return (
    <Checkbox
      checked={state.settings.getValue("appearance:compact_mode")}
      onChange={(event) =>
        state.settings.setValue(
          "appearance:compact_mode",
          event.currentTarget.checked,
        )
      }
    >
      <Trans>Compact mode</Trans>
    </Checkbox>
  );
}
