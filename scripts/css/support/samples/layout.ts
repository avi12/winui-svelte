import type { Samples } from "#scripts/css/support/sample.ts";
import { sample } from "#scripts/css/support/sample.ts";

const GRID = "<grid class=\"x\"><button class=\"a\">a</button><button class=\"b\">b</button></grid>";
const CANVAS = "<canvas class=\"x\"><button class=\"b\">b</button><border class=\"a\"></border></canvas>";
const LOGICAL_BORDERS = ["border", "border-top", "border-right", "border-bottom", "border-left", "border-block", "border-block-start", "border-block-end", "border-inline", "border-inline-start", "border-inline-end"];
const CORNERS = ["border-radius", "border-top-left-radius", "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius", "border-start-start-radius", "border-start-end-radius", "border-end-end-radius", "border-end-start-radius"];
const SIDEWAYS_INSETS = ["left", "right", "inset-inline", "inset-inline-start", "inset-inline-end"];
const ALIGNMENTS = ["align-items", "align-self", "justify-items", "justify-self", "place-items", "place-self"];
const STACK = "<stack-panel class=\"x\"><button class=\"a\">a</button><button class=\"b\">b</button></stack-panel>";

/** Boxes, grids, flex containers and positions. */
export const LAYOUT_SAMPLES: Samples = new Map([
  // A border with no style is none, whatever its width and color
  ...LOGICAL_BORDERS.flatMap(property => [
    ...["thin", "medium", "thick"].map(width => [`css.properties.${property}.${width}`, sample({ css: `${property}: ${width} solid red` })] as const),
    [`css.properties.${property}.transparent`, sample({ css: `${property}: 1px solid transparent` })] as const,
    [`css.properties.${property}.currentColor`, sample({ css: `color: red; ${property}: 1px solid currentColor` })] as const
  ]),
  ...LOGICAL_BORDERS.map(property => [`css.properties.${property}-color.currentColor`, sample({
    css: `color: red; ${property}-color: currentColor`
  })] as const),
  ...CORNERS.map(property => [`css.properties.${property}.percentages`, sample({
    css: `width: 40px; height: 40px; ${property}: 50%`
  })] as const),
  ...SIDEWAYS_INSETS.map(property => [`css.properties.${property}.anchor`, sample({
    css: `.b { anchor-name: --a; } .a { position: absolute; position-anchor: --a; ${property}: anchor(center); }`,
    markup: CANVAS
  })] as const),
  ["css.properties.inset.anchor", sample({
    css: ".b { anchor-name: --a; } .a { position: absolute; position-anchor: --a; inset: anchor(bottom) auto auto anchor(left); }",
    markup: CANVAS
  })],
  ...ALIGNMENTS.map(property => [`css.properties.${property}.safe`, sample({
    css: `.x { ${property}: safe center; }`,
    markup: GRID
  })] as const),
  ...ALIGNMENTS.map(property => [`css.properties.${property}.unsafe`, sample({
    css: `.x { ${property}: unsafe center; }`,
    markup: GRID
  })] as const),
  ["css.properties.position", sample({
    css: ".a { position: absolute; top: 1px; left: 2px; }",
    markup: CANVAS
  })],
  ["css.properties.position-try-fallbacks.position-area", sample({
    css: ".b { anchor-name: --a; } .a { position: absolute; position-anchor: --a; position-area: bottom; position-try-fallbacks: top, right; }",
    markup: CANVAS
  })],
  ["css.properties.position-visibility", sample({ css: "position-visibility: no-overflow" })],
  ["css.properties.visibility", sample({ css: "visibility: hidden" })],
  ["css.properties.overflow-anchor", sample({ css: "overflow-anchor: none" })],
  ["css.properties.field-sizing", sample({ css: "field-sizing: content" })],
  ["css.properties.custom-property", sample({ css: "--tint: red; color: var(--tint)" })],
  ["css.properties.grid-template-columns.animation", sample({
    css: "@keyframes a { from { grid-template-columns: 1fr 1fr; } to { grid-template-columns: 2fr 1fr; } } .x { animation: a 1s; }"
  })],
  ["css.properties.grid-template-rows.animation", sample({
    css: "@keyframes a { from { grid-template-rows: 1fr 1fr; } to { grid-template-rows: 2fr 1fr; } } .x { animation: a 1s; }"
  })],
  ["css.properties.align-items", sample({
    css: ".x { align-items: center; }",
    markup: GRID
  })],
  ["css.properties.align-content", sample({
    css: ".x { align-content: center; }",
    markup: GRID
  })],
  ["css.properties.justify-items", sample({
    css: ".x { justify-items: center; }",
    markup: GRID
  })],
  ["css.properties.justify-content", sample({
    css: ".x { justify-content: space-between; }",
    markup: GRID
  })],
  ["css.properties.place-items", sample({
    css: ".x { place-items: center; }",
    markup: GRID
  })],
  ["css.properties.place-content", sample({
    css: ".x { place-content: center; }",
    markup: GRID
  })],
  ["css.properties.flex", sample({
    css: ".x { display: flex; } .a { flex: 1; }",
    markup: GRID
  })],
  ["css.properties.flex-basis", sample({
    css: ".a { flex-basis: 100px; }",
    markup: STACK
  })],
  ["css.properties.flex.auto", sample({
    css: ".x { display: flex; } .a { flex: auto; }",
    markup: GRID
  })],
  ["css.properties.flex.content", sample({
    css: ".x { display: flex; } .a { flex: content; }",
    markup: GRID
  })],
  ["css.properties.flex-grow", sample({
    css: ".x { display: flex; } .a { flex-grow: 1; }",
    markup: GRID
  })],
  ["css.properties.flex-shrink", sample({
    css: ".a { flex-shrink: 1; }",
    markup: STACK
  })],
  ["css.properties.order", sample({
    css: ".a { order: 1; }",
    markup: STACK
  })],
  ["css.properties.align-items.anchor-center", sample({
    css: ".x { align-items: anchor-center; }",
    markup: GRID
  })],
  ["css.properties.align-items.baseline", sample({
    css: ".x { align-items: baseline; }",
    markup: GRID
  })],
  ["css.properties.align-items.flow-start", sample({
    css: ".x { align-items: flow-start; }",
    markup: GRID
  })],
  ["css.properties.align-items.flow-end", sample({
    css: ".x { align-items: flow-end; }",
    markup: GRID
  })],
  ["css.properties.justify-content.right", sample({
    css: ".x { justify-content: right; }",
    markup: GRID
  })],
  ["css.properties.justify-content.safe", sample({
    css: ".x { justify-content: safe center; }",
    markup: GRID
  })],
  ["css.properties.justify-content.unsafe", sample({
    css: ".x { justify-content: unsafe center; }",
    markup: GRID
  })],
  ["css.properties.justify-content.space-around", sample({
    css: ".x { justify-content: space-around; }",
    markup: GRID
  })],
  ["css.properties.justify-content.space-between", sample({
    css: ".x { justify-content: space-between; }",
    markup: GRID
  })],
  ["css.properties.justify-content.space-evenly", sample({
    css: ".x { justify-content: space-evenly; }",
    markup: GRID
  })],
  ["css.properties.justify-content.flow-start", sample({
    css: ".x { justify-content: flow-start; }",
    markup: GRID
  })],
  ["css.properties.justify-content.flow-end", sample({
    css: ".x { justify-content: flow-end; }",
    markup: GRID
  })],
  ["css.properties.place-content.baseline", sample({
    css: ".x { place-content: baseline; }",
    markup: GRID
  })],
  ["css.properties.place-content.center", sample({
    css: ".x { place-content: center; }",
    markup: GRID
  })],
  ["css.properties.place-content.end", sample({
    css: ".x { place-content: end; }",
    markup: GRID
  })],
  ["css.properties.place-content.flex-end", sample({
    css: ".x { place-content: flex-end; }",
    markup: GRID
  })],
  ["css.properties.place-content.space-around", sample({
    css: ".x { place-content: space-around; }",
    markup: GRID
  })],
  ["css.properties.place-content.space-between", sample({
    css: ".x { place-content: space-between; }",
    markup: GRID
  })],
  ["css.properties.place-content.space-evenly", sample({
    css: ".x { place-content: space-evenly; }",
    markup: GRID
  })],
  ["css.properties.place-content.flow-start", sample({
    css: ".x { place-content: flow-start; }",
    markup: GRID
  })],
  ["css.properties.place-content.flow-end", sample({
    css: ".x { place-content: flow-end; }",
    markup: GRID
  })],
  ["css.properties.place-items.anchor-center", sample({
    css: ".x { place-items: anchor-center; }",
    markup: GRID
  })],
  ["css.properties.place-items.baseline", sample({
    css: ".x { place-items: baseline; }",
    markup: GRID
  })],
  ["css.properties.place-items.flow-start", sample({
    css: ".x { place-items: flow-start; }",
    markup: GRID
  })],
  ["css.properties.place-items.flow-end", sample({
    css: ".x { place-items: flow-end; }",
    markup: GRID
  })],
  ["css.properties.grid-template-columns.fit-content", sample({ css: "grid-template-columns: fit-content(100px) 1fr" })],
  ["css.properties.grid-template-columns.minmax", sample({ css: "grid-template-columns: minmax(100px, 1fr) auto" })],
  ["css.properties.grid-template-columns.repeat", sample({ css: "grid-template-columns: repeat(3, 1fr)" })],
  ["css.properties.grid-template-columns.subgrid", sample({ css: "grid-template-columns: subgrid" })],
  ["css.properties.grid-template-rows.fit-content", sample({ css: "grid-template-rows: fit-content(100px) 1fr" })],
  ["css.properties.grid-template-rows.minmax", sample({ css: "grid-template-rows: minmax(100px, 1fr) auto" })],
  ["css.properties.grid-template-rows.repeat", sample({ css: "grid-template-rows: repeat(3, 1fr)" })],
  ["css.properties.grid-template-rows.subgrid", sample({ css: "grid-template-rows: subgrid" })],
  ["css.properties.grid-template-areas", sample({
    css: ".x { grid-template-columns: 1fr 1fr; grid-template-areas: \"one two\"; } .a { grid-area: one; } .b { grid-area: two; }",
    markup: GRID
  })],
  ["css.properties.grid-template", sample({ css: "grid-template: auto 1fr / 1fr 1fr" })],
  ["css.properties.grid", sample({ css: "grid: auto-flow / 1fr 1fr" })],
  ["css.properties.grid-auto-flow", sample({
    css: ".x { grid-template-columns: 1fr 1fr; grid-auto-flow: row; }",
    markup: GRID
  })],
  ["css.properties.grid-auto-rows", sample({
    css: ".x { grid-template-columns: 1fr; grid-auto-rows: 40px; }",
    markup: GRID
  })],
  ["css.properties.grid-auto-columns", sample({
    css: ".x { grid-auto-flow: column; grid-auto-columns: 40px; }",
    markup: GRID
  })],
  ["css.properties.border-radius.4_values_for_4_corners", sample({ css: "border-radius: 1px 2px 3px 4px" })],
  ["css.properties.border-radius.elliptical_borders", sample({ css: "border-radius: 10px / 5px" })],
  ["css.properties.overflow.multiple_keywords", sample({ css: "overflow: auto hidden" })],
  ["css.properties.display.multi-keyword_values", sample({ css: "display: block flow" })],
  ["css.properties.z-index.negative_values", sample({ css: "z-index: -1" })],
  ["css.properties.position-area", sample({
    css: ".b { anchor-name: --a; } .a { position: absolute; position-anchor: --a; position-area: bottom; }",
    markup: CANVAS
  })],
  ["css.properties.position-anchor", sample({
    css: ".b { anchor-name: --a; } .a { position: absolute; position-anchor: --a; top: anchor(bottom); }",
    markup: CANVAS
  })]
]);
