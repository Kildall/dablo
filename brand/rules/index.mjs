// Ordered rule list. Later tasks add brand/rules/look.mjs and
// append its exports here, in order.
import name from "./name.mjs";
import wording from "./wording.mjs";

export default [...name, ...wording];
