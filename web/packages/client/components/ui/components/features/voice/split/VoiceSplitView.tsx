import { JSX } from "solid-js";

import { Channel } from "@stoat/lib";

import { useVoice } from "@revolt/rtc";
import { useState } from "@revolt/state";
import { SplitPanel } from "@revolt/ui/components/layout";

import { VoiceChannelCallCardMount } from "../callCard/VoiceCallCard";

import {
  DEFAULT_SPLIT_RATIO,
  MIN_BOTTOM_PX,
  MIN_TOP_PX,
  SPLIT_RATIO_ID,
  TEXT_PANEL_SECTION,
  VOICE_PANEL_SECTION,
} from "./splitState";

/**
 * Voice channel content: the call above the chat, split by a divider
 *
 * The top pane stays empty: the floating call card fills it while the user
 * is in this channel's call and the call layout is the default one. The
 * chat is rendered once, in the bottom pane, whatever the call does.
 */
export function VoiceSplitView(props: {
  channel: Channel;
  children: JSX.Element;
}) {
  const voice = useVoice();
  const state = useState();

  let pane: HTMLDivElement | undefined;

  const active = () =>
    voice.channel()?.id === props.channel.id && voice.layout() === undefined;
  const voiceShown = () =>
    state.layout.getSectionState(VOICE_PANEL_SECTION, true);
  const textShown = () =>
    state.layout.getSectionState(TEXT_PANEL_SECTION, true);

  const topVisible = () => active() && voiceShown();
  // The chat comes back whenever the call does not fill the top pane
  const bottomVisible = () => textShown() || !active() || !voiceShown();

  return (
    <>
      <VoiceChannelCallCardMount
        channel={props.channel}
        pane={() => (topVisible() ? pane : undefined)}
        hidden={active() && !voiceShown()}
      />
      <SplitPanel
        top={null}
        bottom={props.children}
        topVisible={topVisible()}
        bottomVisible={bottomVisible()}
        ratio={state.layout.getPanelSize(SPLIT_RATIO_ID, DEFAULT_SPLIT_RATIO)}
        onRatioChange={(ratio) =>
          state.layout.setPanelSize(SPLIT_RATIO_ID, ratio)
        }
        minTopPx={MIN_TOP_PX}
        minBottomPx={MIN_BOTTOM_PX}
        topRef={(el) => (pane = el)}
      />
    </>
  );
}
