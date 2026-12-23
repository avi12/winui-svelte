import type { UnsupportedArea } from "./area.ts";

const POSITIONED = "is read from a component's <style> block, which opts the window into its parser; a style attribute alone cannot. A <canvas> child places by canvas-left and canvas-top";
const LOWERED = "is lowered by the component build into the children of a <stack-panel> or <grid> written in the same component; a rule inside @media, a container that is a component and a stylesheet outside a component are not reached (write align-self, justify-self and grid-column on the elements instead)";
const OPT_IN = "is read from a component's <style> block, which opts the window into its parser; a style attribute alone cannot";

/** Boxes, grids, flex containers and positions. */
export const LAYOUT_REASONS: UnsupportedArea = {
  properties: [
    {
      names: ["position"],
      reason: `${POSITIONED} (position, top, left, right, bottom and inset)`
    },
    {
      names: ["inset", "top", "left", "right", "bottom"],
      reason: POSITIONED
    },
    {
      names: ["order", "flex", "flex-grow", "flex-shrink", "flex-basis", "align-items", "justify-items", "place-items", "justify-content", "align-content", "place-content"],
      reason: LOWERED
    },
    {
      names: ["grid-template-areas"],
      reason: "a grid has no named areas; place a child with grid-column and grid-row (or grid-area: row / column / row-end / column-end)"
    },
    {
      names: ["grid-template"],
      reason: "write grid-template-columns and grid-template-rows"
    },
    {
      names: ["grid-auto-flow"],
      reason: "a WinUI grid places a child by its Grid.Row and Grid.Column (default 0): there is no auto-placement; set grid-column and grid-row"
    },
    {
      names: ["grid-auto-rows"],
      reason: "a WinUI grid has the rows grid-template-rows lists and no implicit ones"
    },
    {
      names: ["grid-auto-columns"],
      reason: "a WinUI grid has the columns grid-template-columns lists and no implicit ones"
    },
    {
      names: ["aspect-ratio"],
      reason: `a ratio ${OPT_IN}`
    },
    {
      names: ["float"],
      reason: "WinUI has no float; use a grid or a stack-panel"
    }
  ],
  values: []
};
