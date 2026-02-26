import type { JSX } from "solid-js";

import "mdui/components/switch.js";

type Props = {
  children?: JSX.Element;
  checked?: boolean;
  disabled?: boolean;
  class?: string;
  onChange?: (event: { currentTarget: { checked: boolean } }) => void;
};

/**
 * Toggle switches let users turn an item on or off
 *
 * @library MDUI
 * @specification https://m3.material.io/components/switch
 */
export function Toggle(props: Props) {
  return <mdui-switch {...props} />;
}
