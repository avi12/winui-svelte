import path from "node:path";
import { pathToFileURL } from "node:url";

// What test/css/paint.test.ts looks at: a cell of 100 by 60 px for each way CSS
// paints, clips and masks, on a red stage, so what a cell does not cover is red.

export const CELL_WIDTH = 100;
export const CELL_HEIGHT = 60;
const COLUMNS = 6;
const GAP = 10;
export const STAGE = {
  width: 670,
  height: 430
};

/** The colors the cells are made of, by the letter a row of the test writes for each. */
export const COLORS = {
  R: "FF0000",
  Y: "FFFF00",
  B: "0000FF",
  G: "00FF00",
  W: "FFFFFF"
} as const;

function file(name: string) {
  return pathToFileURL(path.join(import.meta.dirname, name)).href;
}

const CURSOR_FILE = path.join(process.env["SystemRoot"] ?? "C:\\Windows", "Cursors", "aero_link.cur").replaceAll("\\", "/");
/** How many of the cells have a cursor of their own. */
export const CURSOR_COUNT = 3;
const RING = "M0 0L60 0L60 60L0 60Z M20 20L40 20L40 40L20 40Z";

export interface Cell {
  readonly name: string;
  readonly type: "border" | "ellipse" | "image" | "path" | "rectangle";
  readonly css: string;
  /** The data of a path that has some of its own */
  readonly data?: string;
  /** The file an image shows */
  readonly source?: string;
  /** Points of the cell and the letter of the color each is */
  readonly expected: readonly (readonly [x: number, y: number, letter: string])[];
}

const BOX = "background-color: #ffff00;";
const IMAGE_SIZE = "width: 100px; height: 60px;";

export const CELLS: readonly Cell[] = [
  {
    name: "filter: drop-shadow(), with nothing drawn around the element and its shadow",
    type: "rectangle",
    css: "fill: #ffff00; width: 40px; height: 40px; filter: drop-shadow(30px 15px 0 #0000ff)",
    expected: [[10, 10, "Y"], [60, 45, "B"], [80, 5, "R"], [10, 55, "R"], [90, 30, "R"]]
  },
  {
    name: "clip-path: rect()",
    type: "border",
    css: `${BOX} clip-path: rect(10px 90px 50px 10px); cursor: none`,
    expected: [[5, 30, "R"], [15, 15, "Y"], [85, 45, "Y"], [95, 30, "R"], [50, 55, "R"]]
  },
  {
    name: "clip-path: shape() with percentages",
    type: "border",
    css: `${BOX} clip-path: shape(from 50% 0, line to 100% 100%, hline to left, close); cursor: zoom-in`,
    expected: [[10, 10, "R"], [90, 10, "R"], [50, 30, "Y"], [10, 57, "Y"]]
  },
  {
    name: "clip-path: polygon() with round corners",
    type: "border",
    css: `${BOX} clip-path: polygon(round 20px, 0 0, 100% 0, 100% 100%, 0 100%); cursor: url("${CURSOR_FILE}") 4 4, pointer`,
    expected: [[3, 3, "R"], [97, 57, "R"], [50, 3, "Y"], [10, 10, "Y"]]
  },
  {
    name: "corner-shape: bevel with a border",
    type: "border",
    css: `${BOX} border: 4px solid #0000ff; corner: 20px bevel`,
    expected: [[6, 6, "R"], [12, 12, "B"], [20, 20, "Y"], [50, 2, "B"], [98, 30, "B"]]
  },
  {
    name: "clip-path: content-box",
    type: "border",
    css: `${BOX} border: 5px solid #0000ff; padding: 10px; clip-path: content-box`,
    expected: [[10, 30, "R"], [20, 30, "Y"], [80, 40, "Y"], [90, 30, "R"]]
  },
  {
    name: "corner-shape: squircle, outside a circle's corner",
    type: "border",
    css: `${BOX} border-radius: 30px; corner-shape: squircle`,
    expected: [[2, 2, "R"], [7, 7, "Y"], [50, 30, "Y"]]
  },
  {
    name: "mask: a position, a size and no repeat",
    type: "border",
    css: `${BOX} mask: linear-gradient(#000000, #000000) center / 40px 40px no-repeat`,
    expected: [[20, 30, "R"], [50, 30, "Y"], [50, 5, "R"], [80, 30, "R"]]
  },
  {
    name: "mask: an image file, repeated across",
    type: "border",
    css: `${BOX} mask: url("${file("mask.png")}") repeat-x`,
    expected: [[5, 10, "Y"], [15, 10, "R"], [25, 10, "Y"], [35, 10, "R"], [5, 40, "R"]]
  },
  {
    name: "mask-composite: intersect",
    type: "border",
    css: `${BOX} mask-image: linear-gradient(to right, #000000 50%, transparent 50%), linear-gradient(#000000 50%, transparent 50%); mask-composite: intersect`,
    expected: [[20, 10, "Y"], [20, 50, "R"], [80, 10, "R"], [80, 50, "R"]]
  },
  {
    name: "mix-blend-mode: plus-lighter",
    type: "border",
    css: "background-color: #00ff00; mix-blend-mode: plus-lighter",
    expected: [[50, 30, "Y"]]
  },
  {
    name: "mix-blend-mode: plus-darker",
    type: "border",
    css: "background-color: #00ff00; mix-blend-mode: plus-darker",
    expected: [[50, 30, "K"]]
  },
  {
    name: "box-shadow: inset",
    type: "border",
    css: `${BOX} box-shadow: inset 0 0 0 10px #0000ff`,
    expected: [[5, 30, "B"], [50, 5, "B"], [50, 30, "Y"], [95, 30, "B"]]
  },
  {
    name: "border-image: a gradient",
    type: "border",
    css: `${BOX} border: 10px solid #000000; border-image: linear-gradient(to right, #0000ff 50%, #00ff00 50%) 1`,
    expected: [[5, 30, "B"], [30, 5, "B"], [70, 5, "G"], [95, 30, "G"], [50, 30, "Y"]]
  },
  {
    name: "d with fill-rule: evenodd",
    type: "path",
    css: `d: path("${RING}"); fill: #ffff00; fill-rule: evenodd`,
    expected: [[10, 30, "Y"], [30, 30, "R"], [70, 30, "R"]]
  },
  {
    name: "d fills nonzero, as an SVG path does",
    type: "path",
    css: `d: path("${RING}"); fill: #ffff00`,
    expected: [[10, 30, "Y"], [30, 30, "Y"]]
  },
  {
    name: "fill-rule: nonzero over the data a path has",
    type: "path",
    css: "fill: #ffff00; fill-rule: nonzero",
    data: RING,
    expected: [[10, 30, "Y"], [30, 30, "Y"]]
  },
  {
    name: "a path's own data without fill-rule stays even-odd",
    type: "path",
    css: "fill: #ffff00",
    data: RING,
    expected: [[10, 30, "Y"], [30, 30, "R"]]
  },
  {
    name: "r on an ellipse",
    type: "ellipse",
    css: "r: 20px; fill: #ffff00",
    expected: [[20, 20, "Y"], [3, 3, "R"], [38, 20, "Y"], [45, 20, "R"]]
  },
  {
    name: "fill-opacity",
    type: "rectangle",
    css: "width: 100px; height: 60px; fill: #0000ff; fill-opacity: 0.5",
    expected: [[50, 30, "P"]]
  },
  {
    name: "clip-path: circle() in the padding box",
    type: "border",
    css: `${BOX} border: 10px solid #0000ff; clip-path: circle(closest-side) padding-box`,
    expected: [[50, 5, "R"], [50, 13, "Y"], [25, 30, "R"], [50, 30, "Y"]]
  },
  {
    name: "object-fit: scale-down keeps a small image as it is, in the middle",
    type: "image",
    source: file("halves.png"),
    css: `${IMAGE_SIZE} object-fit: scale-down`,
    expected: [[20, 30, "R"], [35, 30, "B"], [65, 30, "G"], [80, 30, "R"], [50, 15, "R"]]
  },
  {
    name: "object-fit: scale-down shrinks a large one",
    type: "image",
    source: file("wide.png"),
    css: `${IMAGE_SIZE} object-fit: scale-down`,
    expected: [[15, 30, "B"], [50, 30, "W"], [85, 30, "G"], [50, 10, "R"]]
  },
  {
    name: "object-fit: cover shows the middle",
    type: "image",
    source: file("wide.png"),
    css: `${IMAGE_SIZE} object-fit: cover`,
    expected: [[5, 30, "W"], [95, 30, "W"]]
  },
  {
    name: "object-position: right shows the end",
    type: "image",
    source: file("wide.png"),
    css: `${IMAGE_SIZE} object-fit: cover; object-position: right`,
    expected: [[5, 30, "G"], [95, 30, "G"]]
  },
  {
    name: "object-position: a distance from a side, and the clip of the box",
    type: "image",
    source: file("halves.png"),
    css: `${IMAGE_SIZE} object-fit: none; object-position: right 10px bottom 5px`,
    expected: [[45, 40, "R"], [55, 40, "B"], [85, 50, "G"], [95, 50, "R"], [70, 57, "R"]]
  },
  {
    name: "image-orientation: from-image is what WinUI does",
    type: "image",
    source: file("turned.jpg"),
    css: IMAGE_SIZE,
    expected: [[50, 10, "B"], [50, 50, "G"], [15, 30, "R"]]
  },
  {
    name: "mask-image: one gradient over the element",
    type: "border",
    css: `${BOX} mask-image: linear-gradient(to right, #000000 50%, transparent 50%)`,
    expected: [[20, 30, "Y"], [80, 30, "R"]]
  },
  {
    name: "a filter and a clip-path together",
    type: "border",
    css: "background-color: #ffff00; filter: invert(1); clip-path: inset(0 50px 0 0)",
    expected: [[20, 30, "B"], [80, 30, "R"]]
  },
  {
    name: "box-shadow: composition, outside and inside",
    type: "border",
    css: `${BOX} -winui-shadow: composition; box-shadow: 6px 0 0 #0000ff, inset 0 10px 0 #00ff00`,
    expected: [[103, 30, "B"], [40, 5, "G"], [40, 40, "Y"], [108, 30, "R"]]
  },
  {
    name: "clip-path beside overflow: hidden, which is a clip of its own",
    type: "border",
    css: `${BOX} overflow: hidden; clip-path: circle(20px)`,
    expected: [[50, 30, "Y"], [10, 30, "R"]]
  },
  {
    name: "fill: none leaves the inside unpainted",
    type: "path",
    css: `d: path("M2 2L58 2L58 58L2 58Z"); fill: none; stroke: #ffff00; stroke-width: 4px`,
    expected: [[2, 30, "Y"], [30, 30, "R"]]
  },
  {
    name: "clip-path of an image that covers its box is the box's",
    type: "image",
    source: file("wide.png"),
    css: `${IMAGE_SIZE} object-fit: cover; clip-path: circle(30px)`,
    expected: [[15, 30, "R"], [50, 30, "W"], [85, 30, "R"]]
  }
];

/** Where the cell at `iCell` is on the stage. */
export function placeOf(iCell: number) {
  return {
    x: GAP + iCell % COLUMNS * (CELL_WIDTH + GAP),
    y: GAP + Math.floor(iCell / COLUMNS) * (CELL_HEIGHT + GAP)
  };
}
