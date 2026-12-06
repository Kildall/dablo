import { Show } from "solid-js";

import { useLingui } from "@lingui/solid/macro";
import { Channel } from "@stoat/lib";

import { useVoice } from "@revolt/rtc";
import { useState } from "@revolt/state";
import { IconButton } from "@revolt/ui/components/design";
import { Symbol } from "@revolt/ui/components/utils/Symbol";

import { inSplitPane } from "./splitMode";
import {
  TEXT_PANEL_SECTION,
  VOICE_PANEL_SECTION,
  canHidePanel,
} from "./splitState";

/**
 * Call card buttons hiding the voice panel and hiding or showing the text
 * chat, while the card fills the split view's top pane
 */
export function PanelToggleButtons(props: { size: "xs" | "sm" }) {
  const state = useState();
  const { t } = useLingui();

  const visible = () => ({
    voice: state.layout.getSectionState(VOICE_PANEL_SECTION, true),
    text: state.layout.getSectionState(TEXT_PANEL_SECTION, true),
  });

  const textLabel = () =>
    visible().text ? t`Hide text chat` : t`Show text chat`;

  /**
   * Tooltip naming the button, or saying why it is disabled
   */
  const tooltip = (label: string, enabled: boolean) => ({
    placement: "top" as const,
    content: () => (enabled ? label : t`One panel must stay visible`),
    aria: label,
  });

  return (
    <Show when={props.size === "sm" && inSplitPane()}>
      <IconButton
        size={props.size}
        variant="standard"
        isDisabled={!canHidePanel("voice", visible())}
        onPress={() =>
          state.layout.setSectionState(VOICE_PANEL_SECTION, false, true)
        }
        use:floating={{
          tooltip: tooltip(
            t`Hide voice panel`,
            canHidePanel("voice", visible()),
          ),
        }}
      >
        <Symbol>tv_off</Symbol>
      </IconButton>
      <IconButton
        size={props.size}
        variant="standard"
        isDisabled={!canHidePanel("text", visible())}
        onPress={() =>
          state.layout.toggleSectionState(TEXT_PANEL_SECTION, true)
        }
        use:floating={{
          tooltip: tooltip(textLabel(), canHidePanel("text", visible())),
        }}
      >
        <Show when={visible().text} fallback={<Symbol>chat</Symbol>}>
          <Symbol>speaker_notes_off</Symbol>
        </Show>
      </IconButton>
    </Show>
  );
}

/**
 * Channel header button bringing back the voice panel after the user hid it
 */
export function ShowVoicePanelButton(props: { channel: Channel }) {
  const voice = useVoice();
  const state = useState();
  const { t } = useLingui();

  return (
    <Show
      when={
        voice.channel()?.id === props.channel.id &&
        !state.layout.getSectionState(VOICE_PANEL_SECTION, true)
      }
    >
      <IconButton
        onPress={() =>
          state.layout.setSectionState(VOICE_PANEL_SECTION, true, true)
        }
        use:floating={{
          tooltip: {
            placement: "bottom",
            content: t`Show voice panel`,
          },
        }}
      >
        <Symbol>videocam</Symbol>
      </IconButton>
    </Show>
  );
}
