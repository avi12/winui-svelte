/** The boxes of an element that a clip or a mask is measured in, besides its border box. */
export const GeometryBox = {
  MARGIN: "margin-box",
  PADDING: "padding-box",
  CONTENT: "content-box"
} as const;

/** One of the `GeometryBox` values. */
export type GeometryBox = (typeof GeometryBox)[keyof typeof GeometryBox];

// SVG's boxes are CSS's on an element that is laid out: the fill box is its content, the stroke and view boxes its
// border box. Undefined is the border box, which needs no word.
const BOXES = new Map<string, GeometryBox | undefined>([
  ["border-box", undefined],
  ["stroke-box", undefined],
  ["view-box", undefined],
  ["fill-box", GeometryBox.CONTENT],
  ["margin-box", GeometryBox.MARGIN],
  ["padding-box", GeometryBox.PADDING],
  ["content-box", GeometryBox.CONTENT]
]);

/** Whether a word names a box of the element. */
export function isGeometryBox(word: string) {
  return BOXES.has(word.toLowerCase());
}

/** The box a word names; undefined for the border box. */
export function cssBoxOf(word: string | undefined) {
  return BOXES.get(word?.toLowerCase() ?? "");
}
