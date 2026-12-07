// Ordered rule list (default export). Rules apply in order; a later rule sees
// earlier output: the look's anchors match the text the name and wording rules leave.
import look from "./look.mjs";
import name from "./name.mjs";
import wording from "./wording.mjs";

export default [...name, ...wording, ...look];
