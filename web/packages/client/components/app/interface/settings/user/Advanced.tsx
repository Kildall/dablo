import { Trans } from "@lingui-solid/solid/macro";

import { useState } from "@revolt/state";
import { Checkbox, Column, Text } from "@revolt/ui";

/**
 * Advanced settings
 */
export default function AdvancedSettings() {
  const state = useState();

  return (
    <Column gap="xl">
      <Column>
        <Checkbox
          checked={state.settings.getValue("appearance:compact_mode")}
          onChange={(e) =>
            state.settings.setValue(
              "appearance:compact_mode",
              e.currentTarget.checked,
            )
          }
        >
          <Trans>Compact mode</Trans>
        </Checkbox>
        <Checkbox
          checked={state.settings.getValue("advanced:copy_id")}
          onChange={(e) =>
            state.settings.setValue("advanced:copy_id", e.currentTarget.checked)
          }
        >
          <Trans>Developer options</Trans>
        </Checkbox>
        <Text class="label">
          <Trans>Show developer information like IDs in context menus</Trans>
        </Text>
      </Column>
    </Column>
  );
}
