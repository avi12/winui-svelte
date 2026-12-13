const NAMESPACE = "http://www.w3.org/2000/svg";
const ICON_SIZE = 16;
const SWATCH_INSET = 2;
const SWATCH_OUTLINE = "#88888888";
export const HINT_HEIGHT = 16;
const HINT_FONT_SIZE = 11;
const HINT_CHARACTER_WIDTH = 6.6;
const HINT_PADDING = 6;
const ESCAPES = new Map([
  ["&", "&amp;"],
  ["<", "&lt;"],
  [">", "&gt;"],
  ["\"", "&quot;"]
]);

function escaped(text: string) {
  return text.replaceAll(/[&<>"]/gu, character => ESCAPES.get(character) ?? character);
}

/** A small square of a CSS color with a faint outline, so a white or a transparent one still shows. */
export function swatchSvg(css: string) {
  const side = ICON_SIZE - 2 * SWATCH_INSET;
  return `<svg xmlns="${NAMESPACE}" width="${ICON_SIZE}" height="${ICON_SIZE}"><rect x="${SWATCH_INSET}" `
    + `y="${SWATCH_INSET}" width="${side}" height="${side}" fill="${escaped(css)}" stroke="${SWATCH_OUTLINE}"/></svg>`;
}

/** The width of the hint that shows a label. */
export function labelWidth(label: string) {
  return Math.ceil(label.length * HINT_CHARACTER_WIDTH + 2 * HINT_PADDING);
}

/** A short label in monospace, as the text hint an editor shows after a value. */
export function labelSvg({ label, color }: {
  label: string;
  color: string;
}) {
  return `<svg xmlns="${NAMESPACE}" width="${labelWidth(label)}" height="${HINT_HEIGHT}"><text x="${HINT_PADDING}" `
    + `y="${HINT_HEIGHT / 2}" font-family="monospace" font-size="${HINT_FONT_SIZE}" fill="${color}" `
    + `dominant-baseline="central">${escaped(label)}</text></svg>`;
}
