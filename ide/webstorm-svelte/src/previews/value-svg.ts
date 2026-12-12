const SIZE = 16;
const NAMESPACE = "http://www.w3.org/2000/svg";
const FRAME = 1;
const FRAME_SIDE = SIZE - 2 * FRAME;
const FAINT = "0.45";
const STROKE = 3;
const END = SIZE - 3;
const START = 3;
const MIDDLE = SIZE / 2;
const TEXT_SIZE = 12;
const LINE_HEIGHT = 2;
const LINE_PITCH = 3;
const LINE_TOP = 3;
const LONG_LINE = 12;
const SHORT_LINE = 7;
const BOX_HEIGHT = 8;
const BOX_TOP = 4;
const NONE_SIDE = 4;
const UNIFORM_SIDE = 8;
const NORMAL_WEIGHT = 400;
const BOLD_WEIGHT = 700;

/** The shared shell of every 16 by 16 picture of a value. */
export function svgOf(inner: string) {
  return `<svg xmlns="${NAMESPACE}" width="${SIZE}" height="${SIZE}">${inner}</svg>`;
}

/** A faint outline of the 16 by 16 box a value is drawn in. */
export function frameOf(color: string) {
  return `<rect x="${FRAME}" y="${FRAME}" width="${FRAME_SIDE}" height="${FRAME_SIDE}" fill="none" stroke="${color}" stroke-opacity="${FAINT}"/>`;
}

function lineOf({ index, width, offset, color }: { index: number; width: number; offset: number; color: string }) {
  return `<rect x="${offset}" y="${LINE_TOP + index * LINE_PITCH}" width="${width}" height="${LINE_HEIGHT}" fill="${color}"/>`;
}

/** Lines of text set left, centered, right or justified. */
export function textAlignmentSvg({ value, color }: { value: string; color: string }) {
  const alignment = value.trim().toLowerCase();
  const lengths = [LONG_LINE, SHORT_LINE, LONG_LINE, SHORT_LINE];
  const offsets = new Map([
    ["left", () => START - 1],
    ["center", (width: number) => (SIZE - width) / 2],
    ["right", (width: number) => SIZE - START + 1 - width],
    ["justify", () => START - 1],
    ["detectfromcontent", () => START - 1]
  ]);
  const offsetOf = offsets.get(alignment);
  if (offsetOf === undefined) {
    return undefined;
  }

  const isJustified = alignment === "justify";
  const lines = lengths.map((length, index) => {
    const width = isJustified ? LONG_LINE : length;
    return lineOf({
       index,
       width,
       offset: offsetOf(width),
       color 
    });
  });
  return svgOf(lines.join(""));
}

/** A picture in a box: not scaled, filling it, fitted inside it or covering it. */
export function stretchSvg({ value, color }: { value: string; color: string }) {
  const stretch = value.trim().toLowerCase();
  const inner = new Map([
    ["none", {
       x: MIDDLE - NONE_SIDE / 2,
       y: MIDDLE - NONE_SIDE / 2,
       width: NONE_SIDE,
       height: NONE_SIDE 
    }],
    ["fill", {
       x: FRAME + 1,
       y: BOX_TOP,
       width: FRAME_SIDE - 2,
       height: BOX_HEIGHT 
    }],
    ["uniform", {
       x: MIDDLE - UNIFORM_SIDE / 2,
       y: BOX_TOP,
       width: UNIFORM_SIDE,
       height: BOX_HEIGHT 
    }],
    ["uniformtofill", {
       x: FRAME,
       y: FRAME,
       width: FRAME_SIDE,
       height: FRAME_SIDE 
    }]
  ]).get(stretch);
  if (inner === undefined) {
    return undefined;
  }

  const box = `<rect x="${FRAME}" y="${BOX_TOP}" width="${FRAME_SIDE}" height="${BOX_HEIGHT}" fill="none" stroke="${color}" stroke-opacity="${FAINT}"/>`;
  return svgOf(`${box}<rect x="${inner.x}" y="${inner.y}" width="${inner.width}" height="${inner.height}" fill="${color}" fill-opacity="${FAINT}"/>`);
}

/** The end of a thick line: flat, square, round or a triangle. */
export function penCapSvg({ value, color }: { value: string; color: string }) {
  const cap = value.trim().toLowerCase();
  const shapes = new Map([
    ["flat", "butt"],
    ["square", "square"],
    ["round", "round"]
  ]);
  const linecap = shapes.get(cap);
  if (linecap !== undefined) {
    return svgOf(`<line x1="${START + 1}" y1="${MIDDLE}" x2="${END - 1}" y2="${MIDDLE}" stroke="${color}" stroke-width="${STROKE * 2}" stroke-linecap="${linecap}"/>`);
  }

  if (cap !== "triangle") {
    return undefined;
  }

  return svgOf(
    `<line x1="${START}" y1="${MIDDLE}" x2="${END - 2}" y2="${MIDDLE}" stroke="${color}" stroke-width="${STROKE * 2}"/>` +
      `<polygon points="${END - 2},${MIDDLE - STROKE} ${END + 1},${MIDDLE} ${END - 2},${MIDDLE + STROKE}" fill="${color}"/>`
  );
}

/** The corner where two thick lines meet: mitered, beveled or rounded. */
export function penJoinSvg({ value, color }: { value: string; color: string }) {
  const join = value.trim().toLowerCase();
  const linejoin = new Map([
    ["miter", "miter"],
    ["bevel", "bevel"],
    ["round", "round"]
  ]).get(join);
  if (linejoin === undefined) {
    return undefined;
  }

  return svgOf(`<polyline points="${START},${END} ${MIDDLE},${START} ${END},${END}" fill="none" stroke="${color}" stroke-width="${STROKE}" stroke-linejoin="${linejoin}" stroke-miterlimit="10"/>`);
}

function weightOf(value: string) {
  const named = new Map([
    ["thin", 100],
    ["extralight", 200],
    ["light", 300],
    ["semilight", 350],
    ["normal", NORMAL_WEIGHT],
    ["regular", NORMAL_WEIGHT],
    ["medium", 500],
    ["semibold", 600],
    ["bold", BOLD_WEIGHT],
    ["extrabold", 800],
    ["black", 900],
    ["extrablack", 950]
  ]);
  const weight = named.get(value.trim().toLowerCase()) ?? Number(value);
  return Number.isFinite(weight) && weight > 0 ? weight : undefined;
}

function sampleSvg({ attributes, color }: { attributes: string; color: string }) {
  return svgOf(`<text x="${MIDDLE}" y="${MIDDLE}" font-size="${TEXT_SIZE}" fill="${color}" text-anchor="middle" dominant-baseline="central" ${attributes}>Aa</text>`);
}

/** The letters "Aa" in the weight the value names. */
export function fontWeightSvg({ value, color }: { value: string; color: string }) {
  const weight = weightOf(value);
  return weight === undefined ? undefined : sampleSvg({
     attributes: `font-weight="${weight}"`,
     color 
  });
}

/** The letters "Aa" in the style the value names. */
export function fontStyleSvg({ value, color }: { value: string; color: string }) {
  const style = value.trim().toLowerCase();
  const isKnown = style === "normal" || style === "italic" || style === "oblique";
  return isKnown ? sampleSvg({
     attributes: `font-style="${style}"`,
     color 
  }) : undefined;
}
