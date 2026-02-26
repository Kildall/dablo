import { Trans } from "@lingui-solid/solid/macro";

import { useState } from "@revolt/state";
import {
  CategoryButton,
  Checkbox,
  Column,
  Text,
  Toggle,
  iconSize,
} from "@revolt/ui";
import { styled } from "styled-system/jsx";

import MdMemory from "@material-design-icons/svg/outlined/memory.svg?component-solid";
import MdRateReview from "@material-design-icons/svg/outlined/rate_review.svg?component-solid";
import MdSmartToy from "@material-design-icons/svg/outlined/smart_toy.svg?component-solid";

import { useSettingsNavigation } from "../Settings";

/**
 * Link without decorations
 */
const Link = styled("a", {
  base: {
    textDecoration: "none",
  },
});

export default function DeveloperOptionsSettings() {
  const state = useState();
  const { navigate } = useSettingsNavigation();
  const devMode = () => state.settings.getValue("advanced:developer_mode");
  return (
    <Column gap="xl">
      <Column>
        <Toggle
          checked={devMode()}
          onChange={(e) =>
            state.settings.setValue(
              "advanced:developer_mode",
              e.currentTarget.checked,
            )
          }
        >
          <Trans>Developer Mode</Trans>
        </Toggle>
        <Text class="label">
          <Trans>Enable advanced developer features</Trans>
        </Text>
      </Column>
      <Column>
        <Checkbox
          disabled={!devMode()}
          checked={state.settings.getValue("advanced:copy_id")}
          onChange={(e) =>
            state.settings.setValue("advanced:copy_id", e.currentTarget.checked)
          }
        >
          <Trans>Show IDs in context menus</Trans>
        </Checkbox>
        <Text class="label">
          <Trans>Show developer information like IDs in context menus</Trans>
        </Text>
      </Column>
      <CategoryButton.Group>
        <CategoryButton
          action="chevron"
          icon={<MdSmartToy {...iconSize(22)} />}
          onClick={() => navigate("bots")}
          description={<Trans>Create and manage bots</Trans>}
        >
          <Trans>My Bots</Trans>
        </CategoryButton>
        <CategoryButton
          action="chevron"
          icon={<MdRateReview {...iconSize(22)} />}
          onClick={() => navigate("feedback")}
          description={<Trans>Report bugs and suggest features</Trans>}
        >
          <Trans>Feedback</Trans>
        </CategoryButton>
        <Link href="https://github.com/stoatchat" target="_blank">
          <CategoryButton
            action="external"
            icon={<MdMemory {...iconSize(22)} />}
            onClick={() => void 0}
            description={<Trans>View the source code on GitHub</Trans>}
          >
            <Trans>Source Code</Trans>
          </CategoryButton>
        </Link>
      </CategoryButton.Group>
    </Column>
  );
}
