import { Trans } from "@lingui-solid/solid/macro";
import { css } from "styled-system/css";
import { styled } from "styled-system/jsx";

import { useState } from "@revolt/state";
import {
  CategoryButton,
  Checkbox,
  Column,
  Row,
  Text,
  Toggle,
  iconSize,
} from "@revolt/ui";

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
      <Row align gap="lg" style={{ "margin-top": "var(--gap-xl)" }}>
        <Column grow>
          <Text class="title" size="small">
            <Trans>Developer Mode</Trans>
          </Text>
          <Text class="label">
            <Trans>Enable advanced developer features</Trans>
          </Text>
        </Column>
        <Toggle
          checked={devMode()}
          onChange={(e) => {
            const enabled = e.currentTarget.checked;
            state.settings.setValue("advanced:developer_mode", enabled);
            if (!enabled) {
              state.settings.resetAdvanced();
            }
          }}
        />
      </Row>
      <div
        class={css({
          display: "grid",
          gridTemplateRows: devMode() ? "1fr" : "0fr",
          opacity: devMode() ? 1 : 0,
          transition: "grid-template-rows 0.3s ease, opacity 0.3s ease",
        })}
      >
        <div class={css({ overflow: "hidden" })}>
          <Column gap="xl">
            <Column>
              <Checkbox
                checked={state.settings.getValue("advanced:copy_id")}
                onChange={(e) =>
                  state.settings.setValue(
                    "advanced:copy_id",
                    e.currentTarget.checked,
                  )
                }
              >
                <Trans>Show IDs in context menus</Trans>
              </Checkbox>
              <Text class="label">
                <Trans>
                  Show developer information like IDs in context menus
                </Trans>
              </Text>
            </Column>
          </Column>
        </div>
      </div>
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
