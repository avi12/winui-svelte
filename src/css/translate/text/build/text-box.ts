import type { ExpansionInput } from "#src/css/translate/engine/property-kit.js";
import { longhand } from "#src/css/translate/shorthand/shorthands.js";
import { TEXT_BOX_EDGE, TEXT_BOX_TRIM, TEXT_BOX_TRIMS } from "#src/css/translate/text/text-box-properties.js";
import { NORMAL } from "#src/css/translate/text/text-properties.js";

const TRIM_BOTH = "trim-both";
const NO_TRIM = "none";
const AUTO = "auto";

/** `text-box`: `normal`, or the sides to trim (both when unwritten) and the edges to trim them to. */
export function expandTextBox({ declaration, reader }: ExpansionInput) {
  const words = reader.words.map(word => word.toLowerCase());
  const isNormal = words.length === 1 && words[0] === NORMAL;
  const trim = words.find(word => TEXT_BOX_TRIMS.has(word)) ?? TRIM_BOTH;
  const edges = words.filter(word => !TEXT_BOX_TRIMS.has(word)).join(" ");
  return [
    longhand({
      declaration,
      property: TEXT_BOX_TRIM,
      value: isNormal ? NO_TRIM : trim
    }),
    longhand({
      declaration,
      property: TEXT_BOX_EDGE,
      value: isNormal || edges === "" ? AUTO : edges
    })
  ];
}
