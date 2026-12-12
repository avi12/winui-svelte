import { cssColorOf } from "winui-svelte-ide/css/css-color.ts";
import { codePointOf } from "winui-svelte-ide/completions/glyph-table.ts";
import { SpotKind } from "./spot-types.ts";
import type { Spot } from "./spot-types.ts";

/** What an editor draws before a value: the glyph's character or the color's square. */
export interface InlineDecoration {
  kind: typeof SpotKind.GLYPH | typeof SpotKind.COLOR;
  /** The offset of the value the decoration sits before. */
  offset: number;
  /** The character of the icon font, for a glyph. */
  character?: string;
  /** The CSS color, for a color. */
  color?: string;
}

/**
 * The decorations that the spots of a file are drawn with: one glyph icon or color square before each value that means
 * something, never two of a kind at an offset (a spot found by two scans counts once). A font family is previewed in
 * the hover only, so it has none.
 *
 * @example
 * inlineDecorationsOf([{ kind: "glyph", start: 4, end: 8, text: "Save" }]); // [{ kind: "glyph", offset: 4, character: "" }]
 */
export function inlineDecorationsOf(spots: readonly Spot[]) {
  const seen = new Set<string>();
  const decorations: InlineDecoration[] = [];
  for (const spot of spots) {
    const key = `${spot.kind}:${spot.start}`;
    const isSeen = seen.has(key);
    seen.add(key);

    if (isSeen) {
      continue;
    }

    if (spot.kind === SpotKind.GLYPH) {
      const codePoint = codePointOf(spot.text);
      if (codePoint !== undefined) {
        decorations.push({
          kind: SpotKind.GLYPH,
          offset: spot.start,
          character: String.fromCodePoint(codePoint)
        });
      }
    }

    if (spot.kind === SpotKind.COLOR) {
      const color = cssColorOf(spot.text);
      if (color !== undefined) {
        decorations.push({
          kind: SpotKind.COLOR,
          offset: spot.start,
          color
        });
      }
    }
  }

  return decorations;
}
