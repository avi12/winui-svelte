import type { UnsupportedArea } from "./area.ts";

const POSITIONED = "is read from a component's <style> block, which opts the window into its parser; a style attribute alone cannot. A <canvas> child places by canvas-left and canvas-top";
const LOWERED = "is lowered by the component build into the children of a <stack-panel> or <grid> written in the same component; a rule inside @media, a container that is a component and a stylesheet outside a component are not reached (write align-self, justify-self and grid-column on the elements instead)";
const OPT_IN = "is read from a component's <style> block, which opts the window into its parser; a style attribute alone cannot";

const RESOLVED = "is resolved by the component build against the children of a <grid> written in the same component, in a top-level rule: a rule inside @media, a container that is a component and a stylesheet outside a component are not reached (write grid-template-columns, grid-template-rows and the grid-row and grid-column of each child instead)";
const NO_TABLE = "WinUI has no table layout; a <grid> with grid-template-columns: auto lines its cells up, and column-gap and row-gap space them";
const NO_PAGE = "a window has no pages to break; a PrintDocument makes its own from the elements the script gives it";
const NO_COLUMNS = "a WinUI element has one column; text runs on in another with a <rich-text-block-overflow> per column, side by side in a <grid>, which overflowContentTarget links to the <rich-text-block> before it";
const NO_FLOATS = "WinUI flows nothing around a shape; put the two in a <grid> with a column each, or an <inline-ui-container> in the text";
const NO_RULES = "a WinUI panel draws nothing in its gaps; put a <border> of 1px between the children, in a grid track of its own";
const NO_SIDES = "a WinUI border is one solid line; a <rectangle> behind the content draws a dashed one with stroke-dasharray";
const NUMBER_ONLY = "MinWidth, MinHeight, MaxWidth and MaxHeight are numbers; write px, or fit-content for the size of the content";

const LOGICAL_SIDES = ["top", "right", "bottom", "left", "block", "block-start", "block-end", "inline", "inline-start", "inline-end"];
const SIDE_STYLES = LOGICAL_SIDES.map(side => `border-${side}-style`);
const SIDE_BORDERS = LOGICAL_SIDES.map(side => `border-${side}`);
const LIMITS = ["min", "max"].flatMap(limit => ["width", "height", "inline-size", "block-size"].map(size => `${limit}-${size}`));
const WIDTHS = ["width", "inline-size", "min-width", "min-inline-size", "max-width", "max-inline-size"];
const ALIGNMENTS = ["align-items", "align-self", "align-content", "justify-items", "justify-self", "justify-content", "place-items", "place-self", "place-content"];
const RULE_PARTS = [
  "",
  "-break",
  "-color",
  "-inset",
  "-inset-cap",
  "-inset-cap-end",
  "-inset-cap-start",
  "-inset-end",
  "-inset-junction",
  "-inset-junction-end",
  "-inset-junction-start",
  "-inset-start",
  "-style",
  "-visibility-items",
  "-width"
];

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
      names: ["grid-template-areas", "grid-auto-flow", "grid-auto-rows", "grid-auto-columns", "grid-template", "grid"],
      reason: RESOLVED
    },
    {
      names: ["anchor-name", "anchor-scope", "position-anchor", "position-area", "position-try", "position-try-fallbacks", "position-try-order", "position-visibility", "overflow-clip-margin", "contain", "field-sizing"],
      reason: OPT_IN
    },
    {
      names: ["aspect-ratio"],
      reason: `a ratio ${OPT_IN}`
    },
    {
      names: ["margin-trim"],
      reason: "a WinUI panel keeps the margins of its first and last child; space the children with gap, which leaves the edges alone"
    },
    {
      names: ["float", "clear"],
      reason: "WinUI has no float; use a grid or a stack-panel"
    },
    {
      names: ["shape-outside", "shape-margin", "shape-image-threshold"],
      reason: NO_FLOATS
    },
    {
      names: ["border-collapse", "border-spacing", "caption-side", "empty-cells", "table-layout"],
      reason: NO_TABLE
    },
    {
      names: ["columns", "column-count", "column-width", "column-height", "column-fill", "column-span", "column-wrap"],
      reason: NO_COLUMNS
    },
    {
      names: [...["rule", "column-rule", "row-rule"].flatMap(rule => RULE_PARTS.map(part => `${rule}${part}`)), "rule-overlap"],
      reason: NO_RULES
    },
    {
      names: ["break-after", "break-before", "break-inside", "page", "page-break-after", "page-break-before", "page-break-inside", "widows", "orphans", "box-decoration-break"],
      reason: NO_PAGE
    },
    {
      names: ["content-visibility"],
      reason: "WinUI lays out and draws all of an element's content; hide it with visibility: hidden or display: none, and give a long list to an <items-repeater>, which makes only what shows"
    },
    {
      names: ["contain-intrinsic-size", "contain-intrinsic-width", "contain-intrinsic-height", "contain-intrinsic-inline-size", "contain-intrinsic-block-size"],
      reason: "WinUI skips no content that is off screen, so an element always has its own size; give a list that makes only what shows to an <items-repeater> or an <items-view>"
    },
    {
      names: ["vertical-align"],
      reason: "it moves text in its line, and a panel has no lines: write align-self: start, center or end on the child, and font-variant-position: super or sub for a <run>"
    },
    {
      names: ["zoom"],
      reason: "WinUI scales an element after the layout, which keeps its room; write scale, or put the element in a <viewbox> of the size it should take"
    },
    {
      names: ["resize"],
      reason: "a WinUI element has no handle to drag; put a <thumb> at its edge and write the size from its drag events"
    },
    {
      names: ["reading-flow", "reading-order"],
      reason: "WinUI reads and tabs through children in the order of the markup, which order and a reversed flex-direction rewrite; tab-index moves the Tab key alone"
    },
    {
      names: ["interpolate-size"],
      reason: "a size is animated between two numbers; animate to a height in px"
    },
    {
      names: ["frame-sizing"],
      reason: "a <web-view2> has the size its layout gives it, not its page's; read the page's height with executeScriptAsync and set it"
    }
  ],
  values: [
    {
      properties: ["border", "border-style", ...SIDE_BORDERS, ...SIDE_STYLES],
      values: ["dashed", "dotted", "double", "groove", "ridge", "inset", "outset"],
      reason: NO_SIDES
    },
    {
      properties: LIMITS,
      values: ["stretch", "fit-content("],
      reason: NUMBER_ONLY
    },
    {
      properties: WIDTHS,
      values: ["min-content"],
      reason: "WinUI measures no longest word; write a width in px, or max-content"
    },
    {
      properties: ALIGNMENTS,
      values: ["baseline"],
      reason: "a WinUI panel lines children up by their edges, not by their text; put the texts in one <text-block> as <run>s, whose line has one baseline"
    },
    {
      properties: ["align-items", "align-self", "justify-items", "justify-self", "place-items", "place-self"],
      values: ["safe"],
      reason: "WinUI lets an element bigger than its cell overflow on both sides; leave safe out, and give the element a max-width or a max-height"
    },
    {
      properties: ["align-content", "justify-content", "place-content"],
      values: ["unsafe"],
      reason: "the space around the content never goes below 0, so what does not fit runs over the far edge, as safe asks; leave unsafe out"
    },
    {
      properties: ["display"],
      values: ["table", "inline-table", "table-row", "table-cell", "table-column", "table-caption", "table-row-group", "table-header-group", "table-footer-group", "table-column-group"],
      reason: NO_TABLE
    },
    {
      properties: ["display"],
      values: ["ruby", "ruby-base", "ruby-text", "ruby-base-container", "ruby-text-container"],
      reason: "WinUI has no ruby text; write the annotation as a smaller <text-block> above the word, in a <stack-panel>"
    },
    {
      properties: ["display"],
      values: ["math"],
      reason: "WinUI lays out no formulas; show one as an <image>, or in a <web-view2>"
    },
    {
      properties: ["display"],
      values: ["grid-lanes", "inline-grid-lanes"],
      reason: "a grid has rows that line up; for lanes write a <grid> with a <stack-panel> per column, or an <items-view> with a <lined-flow-layout>"
    },
    {
      properties: ["display"],
      values: ["list-item"],
      reason: "WinUI draws no marker beside an element; write the bullet as a <text-block> before it, in a <stack-panel> with flex-direction: row"
    },
    {
      properties: ["contain"],
      values: ["size", "inline-size", "strict"],
      reason: "a WinUI element is measured with its content; give it a width and a height"
    },
    {
      properties: ["container-type", "container"],
      values: ["anchored"],
      reason: "WinUI tells no rule which fallback places an element; style it for every place, or read its position in the script"
    },
    {
      properties: ["position-anchor"],
      values: ["auto"],
      reason: "the anchor of its own is a popover's; a <flyout> opens at the element it belongs to, and any other element names its anchor"
    }
  ]
};
