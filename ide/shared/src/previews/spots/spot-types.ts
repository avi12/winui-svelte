import { SystemFont } from "../../../../../src/components/values/font-family-name.ts";

export const SpotKind = {
  GLYPH: "glyph",
  COLOR: "color",
  FONT: "font"
} as const;
export type SpotKind = (typeof SpotKind)[keyof typeof SpotKind];

export interface Spot {
  kind: SpotKind;
  start: number;
  end: number;
  /** The value: as written, or for a name (`{icon}`), the string the file binds it to. */
  text: string;
  /** A name that stands for the value, which a completion must not replace with one. */
  isReference?: boolean;
}

export function trimmedSpot({ kind, text, start }: {
  kind: SpotKind;
  text: string;
  start: number;
}) {
  const leading = text.length - text.trimStart().length;
  const trimmed = text.trim();
  return {
    kind,
    start: start + leading,
    end: start + leading + trimmed.length,
    text: trimmed
  };
}

export function families({ value, start }: {
  value: string;
  start: number;
}) {
  let cursor = start;
  return value.split(",").map(part => {
    const spot = trimmedSpot({
      kind: SpotKind.FONT,
      text: part,
      start: cursor
    });
    cursor += part.length + 1;
    return {
      ...spot,
      text: spot.text.replaceAll(/^["']|["']$/gu, "")
    };
  });
}


/**
 * The family a `SystemFont` member stands for (`SegoeUI` is `Segoe UI`), or undefined for a name the enum lacks.
 */
export function systemFontFamily(name: string) {
  return Object.entries(SystemFont).find(([key]) => key === name)?.[1];
}
