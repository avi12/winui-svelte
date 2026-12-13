import { ValueKind } from "winui-svelte-ide/previews/value-kinds/value-kind-table.ts";

import { fontStyleSvg, fontWeightSvg, frameOf, penCapSvg, penJoinSvg, stretchSvg, svgOf, textAlignmentSvg } from "winui-svelte-ide/previews/value-kinds/value-svg.ts";

const SIZE = 16;
const FRAME = 1;
const FRAME_SIDE = SIZE - 2 * FRAME;
const MAX_INSET = 6;
const INSET_STEP = 4;
const MAX_RADIUS = 7;
const BAR = 4;
const GAP = 1;

function numbersOf(value: string) {
  const parts = value.split(/[\s,]+/u).filter(part => part !== "");
  const numbers = parts.map(Number);
  return numbers.length === 0 || numbers.some(Number.isNaN) ? undefined : numbers;
}

// WinUI's own shorthand: one number is all four sides, two are horizontal then vertical, four are left, top, right, bottom
function sidesOf(value: string) {
  const numbers = numbersOf(value);
  const [first = 0, second = first, third = first, fourth = second] = numbers ?? [];
  const isValid = numbers !== undefined && [1, 2, 4].includes(numbers.length);
  if (!isValid) {
    return undefined;
  }

  return numbers.length === 2 ? [first, second, first, second] : [first, second, third, fourth];
}

function thicknessSvg({ value, color }: { value: string; color: string }) {
  const sides = sidesOf(value);
  if (sides === undefined) {
    return undefined;
  }

  const [left = 0, top = 0, right = 0, bottom = 0] = sides.map(side => FRAME + 1 + Math.min(MAX_INSET, side / INSET_STEP));
  const width = SIZE - left - right;
  const height = SIZE - top - bottom;
  return svgOf(`${frameOf(color)}<rect x="${left}" y="${top}" width="${width}" height="${height}" fill="${color}"/>`);
}

function cornerRadiusSvg({ value, color }: { value: string; color: string }) {
  const corners = sidesOf(value);
  if (corners === undefined) {
    return undefined;
  }

  const [topLeft = 0, topRight = 0, bottomRight = 0, bottomLeft = 0] = corners.map(radius => Math.min(MAX_RADIUS, radius));
  const near = FRAME;
  const far = SIZE - FRAME;
  const path =
    `M${near + topLeft} ${near}H${far - topRight}A${topRight} ${topRight} 0 0 1 ${far} ${near + topRight}` +
    `V${far - bottomRight}A${bottomRight} ${bottomRight} 0 0 1 ${far - bottomRight} ${far}H${near + bottomLeft}` +
    `A${bottomLeft} ${bottomLeft} 0 0 1 ${near} ${far - bottomLeft}V${near + topLeft}A${topLeft} ${topLeft} 0 0 1 ${near + topLeft} ${near}Z`;
  return svgOf(`<path d="${path}" fill="none" stroke="${color}" stroke-width="2"/>`);
}

const Place = {
   START: "start",
   CENTER: "center",
   END: "end",
   STRETCH: "stretch" 
} as const;
const PLACES = new Map<string, string>([
  ["left", Place.START],
  ["top", Place.START],
  ["center", Place.CENTER],
  ["right", Place.END],
  ["bottom", Place.END],
  ["stretch", Place.STRETCH]
]);

function barSpan(place: string) {
  const start = {
     [Place.START]: FRAME + GAP,
     [Place.CENTER]: (SIZE - BAR) / 2,
     [Place.END]: SIZE - FRAME - GAP - BAR 
  }[place];
  return place === Place.STRETCH ? [FRAME + GAP, FRAME_SIDE - 2 * GAP] : [start ?? FRAME, BAR];
}

function alignmentSvg({ value, color, isHorizontal }: { value: string; color: string; isHorizontal: boolean }) {
  const place = PLACES.get(value.trim().toLowerCase());
  if (place === undefined) {
    return undefined;
  }

  const [from = 0, length = BAR] = barSpan(place);
  const bar = isHorizontal
    ? `<rect x="${from}" y="${FRAME + GAP}" width="${length}" height="${FRAME_SIDE - 2 * GAP}" fill="${color}"/>`
    : `<rect x="${FRAME + GAP}" y="${from}" width="${FRAME_SIDE - 2 * GAP}" height="${length}" fill="${color}"/>`;
  return svgOf(`${frameOf(color)}${bar}`);
}

function orientationSvg({ value, color }: { value: string; color: string }) {
  const orientation = value.trim().toLowerCase();
  if (orientation !== "horizontal" && orientation !== "vertical") {
    return undefined;
  }

  const step = FRAME_SIDE / 3;
  const blocks = [0, 1, 2].map(index => {
    const offset = FRAME + index * step;
    return orientation === "horizontal"
      ? `<rect x="${offset + GAP}" y="${FRAME + GAP * 3}" width="${step - 2 * GAP}" height="${FRAME_SIDE - 6 * GAP}" fill="${color}"/>`
      : `<rect x="${FRAME + GAP * 3}" y="${offset + GAP}" width="${FRAME_SIDE - 6 * GAP}" height="${step - 2 * GAP}" fill="${color}"/>`;
  });
  return svgOf(blocks.join(""));
}

/**
 * A 16 by 16 picture of a prop's value in the editor's text color: how thick the thickness is, how round the corners
 * are, where the alignment puts the content, which way the orientation runs; `undefined` when the kind has no drawing
 * or the value is not one the drawing understands (an expression, a resource).
 */
export function valueSvg({ kind, value, color }: { kind: ValueKind; value: string; color: string }) {
  switch (kind) {
    case ValueKind.THICKNESS:
      return thicknessSvg({
         value,
         color 
      });
    case ValueKind.CORNER_RADIUS:
      return cornerRadiusSvg({
         value,
         color 
      });
    case ValueKind.HORIZONTAL_ALIGNMENT:
      return alignmentSvg({
         value,
         color,
         isHorizontal: true 
      });
    case ValueKind.VERTICAL_ALIGNMENT:
      return alignmentSvg({
         value,
         color,
         isHorizontal: false 
      });
    case ValueKind.ORIENTATION:
      return orientationSvg({
         value,
         color 
      });
    case ValueKind.TEXT_ALIGNMENT:
      return textAlignmentSvg({
         value,
         color 
      });
    case ValueKind.STRETCH:
      return stretchSvg({
         value,
         color 
      });
    case ValueKind.PEN_CAP:
      return penCapSvg({
         value,
         color 
      });
    case ValueKind.PEN_JOIN:
      return penJoinSvg({
         value,
         color 
      });
    case ValueKind.FONT_WEIGHT:
      return fontWeightSvg({
         value,
         color 
      });
    case ValueKind.FONT_STYLE:
      return fontStyleSvg({
         value,
         color 
      });
    default:
      return undefined;
  }
}
