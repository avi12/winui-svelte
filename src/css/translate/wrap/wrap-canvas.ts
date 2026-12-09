// What the built-in layout properties leave to the wrap group. The wrap group
// takes it from them when a sheet opts in, so an app that wraps nothing carries
// none of this.

import { propertyGroups } from "#src/css/translate/properties.js";
import type { GroupInput, PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { isWrappingCanvas } from "./wrap-detect.ts";

const FLEX_DISPLAYS: ReadonlySet<string> = new Set(["flex", "inline-flex"]);
const DISPLAY = "display";
const CLAIMED_MEMBERS: ReadonlySet<string> = new Set([DISPLAY, "flex-direction", "row-gap"]);
const claimed = new WeakSet<PropertyGroup>();

// `flex-wrap` makes the element a wrapping canvas, whose flex display,
// direction and gaps the wrap group reads; `display: none` stays the built-in's.
function isLeftToWrap({ input, member }: {
  input: GroupInput;
  member: string;
}) {
  const isDisplay = member === DISPLAY;
  return isWrappingCanvas(input) && (!isDisplay || FLEX_DISPLAYS.has(input.computed.get(DISPLAY)?.value.toLowerCase() ?? ""));
}

/** Makes the built-in layout groups silent on a wrapping canvas; repeating it does nothing. */
export function claimWrappingCanvases() {
  for (const group of propertyGroups) {
    const [member = ""] = group.members;
    const isClaimable = CLAIMED_MEMBERS.has(member) && !claimed.has(group);
    if (!isClaimable) {
      continue;
    }

    claimed.add(group);
    const lower = group.lower;
    group.lower = input => isLeftToWrap({
      input,
      member
    }) ? [] : lower(input);
  }
}
