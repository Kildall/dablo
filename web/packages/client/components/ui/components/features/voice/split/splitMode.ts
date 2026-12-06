import { createSignal } from "solid-js";

/**
 * Whether the call card currently fills the split view's top pane
 *
 * Set by the call card's positioning effect.
 */
export const [inSplitPane, setInSplitPane] = createSignal(false);
