import { createSignal } from "solid-js";

import { Channel } from "stoat.js";
import { styled } from "styled-system/jsx";

import { DraftMessages, Messages } from "@revolt/app";
import { useClient } from "@revolt/client";
import { TypingIndicator } from "@revolt/ui";

import { MessageComposition } from "../text/Composition";

/**
 * Side panel showing channel messages during a voice call
 */
export function CallMessagesPanel(props: { channel: Channel }) {
  const client = useClient();
  const [lastId] = createSignal<string>();

  let jumpToBottomRef: ((nearby?: string) => void) | undefined;

  return (
    <Panel>
      <Messages
        channel={props.channel}
        limit={50}
        lastReadId={lastId}
        pendingMessages={(pendingProps) => (
          <DraftMessages
            channel={props.channel}
            tail={pendingProps.tail}
            sentIds={pendingProps.ids}
          />
        )}
        typingIndicator={
          <TypingIndicator
            users={props.channel.typing}
            ownId={client().user!.id}
          />
        }
        highlightedMessageId={() => undefined}
        clearHighlightedMessage={() => {}}
        jumpToBottomRef={(ref) => (jumpToBottomRef = ref)}
      />
      <MessageComposition
        channel={props.channel}
        onMessageSend={() => jumpToBottomRef?.()}
      />
    </Panel>
  );
}

const Panel = styled("div", {
  base: {
    width: "100%",
    flexShrink: 0,

    display: "flex",
    flexDirection: "column",

    borderLeft: "1px solid var(--md-sys-color-outline-variant)",
    background: "var(--md-sys-color-surface-container)",
    borderRadius: "0 var(--borderRadius-lg) var(--borderRadius-lg) 0",
    overflow: "hidden",
    padding: "var(--gap-md)",
  },
});
