import { JSX, createContext, useContext } from "solid-js";

import { Channel } from "stoat.js";

export type CallMessagesPanelRenderer = (props: {
  channel: Channel;
}) => JSX.Element;

const CallMessagesPanelContext = createContext<CallMessagesPanelRenderer>();

export const CallMessagesPanelProvider = CallMessagesPanelContext.Provider;

export const useCallMessagesPanel = () => useContext(CallMessagesPanelContext);
