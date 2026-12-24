import type { UnsupportedArea } from "./area.ts";

const EVERY_PROPERTY = ["*"];

/** Why `inherit` is an error for a property WinUI does not inherit. */
export const INHERIT_REASON = "WinUI inherits only the text color, the font and the direction: write the value, or a custom property both elements read";

/** The functions and keywords every property may be written with. */
export const FUNCTION_REASONS: UnsupportedArea = {
  properties: [],
  values: [
    {
      properties: EVERY_PROPERTY,
      values: ["random(", "random-item("],
      reason: "a stylesheet is built once, so every element and every start of the app would get the same number: draw it in the script and set it with a style: directive"
    },
    {
      properties: EVERY_PROPERTY,
      values: ["env("],
      reason: "only the running app knows this one, and a style is built before it: give it a fallback, env(name, 32px), or read the value in the script"
    },
    {
      properties: EVERY_PROPERTY,
      values: ["sibling-index(", "sibling-count("],
      reason: "the build counts siblings in a component's own markup: write it in a rule of the component's <style>, not in a stylesheet file or in @keyframes"
    },
    {
      properties: EVERY_PROPERTY,
      values: ["attr("],
      reason: "the build reads the attributes of a component's own markup: write it in a rule of the component's <style>, not in a stylesheet file or in @keyframes"
    },
    {
      properties: EVERY_PROPERTY,
      values: ["calc-size("],
      reason: "WinUI sizes an element to its content or to a number of px, never to a number computed from its content: write auto or the px, or give it a margin or a padding"
    }
  ]
};
