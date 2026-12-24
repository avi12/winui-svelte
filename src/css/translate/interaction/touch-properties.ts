import { keywordProperty } from "#src/css/translate/engine/property-kit.js";

const TOUCH_ACTION = "touch-action";

/** The member of this group. */
export const TOUCH_MEMBERS = [TOUCH_ACTION];

/**
 * `touch-action`: who a touch that starts on the element belongs to, which is
 * its ManipulationMode. `auto` and `manipulation` leave it to the scroll viewer
 * around the element (`System`), `none` to the element. WinUI zooms on no
 * double tap, so the two mean the same here.
 */
export function touchGroups() {
  return [keywordProperty({
    member: TOUCH_ACTION,
    property: "ManipulationMode",
    choices: new Map([["auto", "System"], ["manipulation", "System"], ["none", "None"]])
  })];
}
