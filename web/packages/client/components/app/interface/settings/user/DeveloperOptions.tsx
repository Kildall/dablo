import { Trans } from "@lingui-solid/solid/macro";
import { useState } from "@revolt/state";
import { Checkbox, Column, Text } from "@revolt/ui";

export default function DeveloperOptionsSettings() {
  const state = useState();
  return (
    <Column gap="xl">
      <Column>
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
