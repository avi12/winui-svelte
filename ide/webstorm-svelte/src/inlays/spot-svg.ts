import { ICON_FONT_FAMILY } from "winui-svelte-ide/previews/preview.ts";

import { escapeHtml } from "#src/language/markdown-html.ts";

const ICON_SIZE = 16;
const GLYPH_FONT_SIZE = 14;
const SWATCH_INSET = 2;
const SAMPLE_WIDTH = 22;
const SWATCH_OUTLINE = "#88888888";
const NAMESPACE = "http://www.w3.org/2000/svg";

/** A Fluent icon, drawn as a character of the icon font in the editor's text color. */
export function glyphSvg({ codePoint, color }: { codePoint: number; color: string }) {
  const middle = ICON_SIZE / 2;
  return (
    `<svg xmlns="${NAMESPACE}" width="${ICON_SIZE}" height="${ICON_SIZE}"><text x="${middle}" y="${middle}" ` +
    `font-family="${escapeHtml(ICON_FONT_FAMILY)}" font-size="${GLYPH_FONT_SIZE}" fill="${color}" ` +
    `text-anchor="middle" dominant-baseline="central">&#${codePoint};</text></svg>`
  );
}

/** A small square of a CSS color with a faint outline, so a white or a transparent one still shows. */
export function swatchSvg(css: string) {
  const side = ICON_SIZE - 2 * SWATCH_INSET;
  return (
    `<svg xmlns="${NAMESPACE}" width="${ICON_SIZE}" height="${ICON_SIZE}"><rect x="${SWATCH_INSET}" ` +
    `y="${SWATCH_INSET}" width="${side}" height="${side}" fill="${escapeHtml(css)}" stroke="${SWATCH_OUTLINE}"/></svg>`
  );
}

/** The letters "Aa" in a font family, as the editor draws the sample of a family it names. */
export function fontSvg({ family, color }: { family: string; color: string }) {
  const middle = ICON_SIZE / 2;
  return (
    `<svg xmlns="${NAMESPACE}" width="${SAMPLE_WIDTH}" height="${ICON_SIZE}"><text x="${SAMPLE_WIDTH / 2}" ` +
    `y="${middle}" font-family="'${escapeHtml(family)}'" font-size="${GLYPH_FONT_SIZE}" fill="${color}" ` +
    `text-anchor="middle" dominant-baseline="central">Aa</text></svg>`
  );
}
