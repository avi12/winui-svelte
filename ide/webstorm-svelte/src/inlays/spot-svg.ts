const GLYPH_FONT_SIZE = 14;
const ICON_FAMILY = "Segoe Fluent Icons";
const SAMPLE_TEXT = "Aa";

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

/** The letters "Aa" in a font family, as the editor draws the sample of a family it names. */
export function fontImage({ family, color }: { family: string; color: string }) {
  return {
    text: SAMPLE_TEXT,
    fontFamily: family,
    color,
    size: GLYPH_FONT_SIZE
  };
}
