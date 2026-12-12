import { escapeHtml } from "#src/language/markdown-html.ts";

const ICON_SIZE = 16;
const GLYPH_FONT_SIZE = 14;
const SWATCH_INSET = 2;
const ICON_FAMILY = "Segoe Fluent Icons";
const SAMPLE_TEXT = "Aa";
const SWATCH_OUTLINE = "#88888888";
const NAMESPACE = "http://www.w3.org/2000/svg";

/** A Fluent icon, as a character of the icon font in the editor's text color, which the IDE draws itself. */
export function glyphImage({ codePoint, color }: { codePoint: number; color: string }) {
  return {
    glyph: {
      fontFamily: ICON_FAMILY,
      codePoint,
      color,
      size: GLYPH_FONT_SIZE
    }
  };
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
export function fontImage({ family, color }: { family: string; color: string }) {
  return {
    text: SAMPLE_TEXT,
    fontFamily: family,
    color,
    size: GLYPH_FONT_SIZE
  };
}
