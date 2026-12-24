import type { Expansion, ExpansionInput, PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { BorderImageLonghand, isBorderRepeat, isBorderSlice } from "./image/border-image-properties.ts";
import { cornerExpansions } from "./clip/corner-shorthands.ts";
import { settledExpansions } from "./settled-properties.ts";
import { splitSlash, splitWords } from "#src/css/parse/math/values.js";
import { maskShorthand } from "#src/css/parse/paint/mask/mask-shorthand.js";
import { BORDER_WIDTH_WORDS, longhand } from "#src/css/translate/shorthand/line-shorthands.js";
import { renamed } from "#src/css/translate/shorthand/logical-shorthands.js";
import { reworded } from "#src/css/translate/shorthand/reworded.js";

// The paint properties only the build expands: the old and the short spellings
// of what a window reads one way.

const AUTO = "auto";
const RECT = /^rect\(/iu;
// What each pointer-events word of SVG hits, where a shape draws: a WinUI element is hit where it is painted
const HIT_WORDS = new Map([
  ["painted", AUTO],
  ["visiblepainted", AUTO]
]);
const NOTHING = "transparent";

// `clip` is the old way to write a `clip-path: rect()`, with commas and with `auto` for no clip.
function expandClip({ declaration, reader }: ExpansionInput) {
  const value = declaration.value.trim();
  const isAuto = value.toLowerCase() === AUTO;
  const isRect = RECT.test(value);
  if (!isAuto && !isRect) {
    reader.expected("auto or rect(top, right, bottom, left)");
    return [];
  }

  return [longhand({
    declaration,
    property: "clip-path",
    value: isAuto ? "none" : value
  })];
}

function expandMask({ declaration, reader }: ExpansionInput) {
  const result = maskShorthand(declaration.value);
  if (!result.isValid) {
    reader.error(`mask: ${result.reason}`);
    return [];
  }

  return [...result.values].map(([property, value]) => longhand({
    declaration,
    property,
    value
  }));
}

function expandPointerEvents({ declaration }: ExpansionInput) {
  const word = declaration.value.trim();
  return [longhand({
    declaration,
    property: declaration.property,
    value: HIT_WORDS.get(word.toLowerCase()) ?? word
  })];
}

function expandStroke({ declaration }: ExpansionInput) {
  const isNone = declaration.value.trim().toLowerCase() === "none";
  return [longhand({
    declaration,
    property: "stroke",
    value: isNone ? NOTHING : declaration.value
  })];
}

// `border-image: <source> <slice> / <width> / <outset> <repeat>`: the words before the first slash and after the last in any order.
function expandBorderImage({ declaration, reader }: ExpansionInput) {
  const [first = "", width = "", outset = "", ...others] = splitSlash(declaration.value);
  const words = [first, width, outset].flatMap(part => splitWords(part));
  const repeats = words.filter(isBorderRepeat);
  const [sources, slices] = [
    splitWords(first).filter(word => !isBorderRepeat(word) && !isBorderSlice(word)),
    splitWords(first).filter(word => isBorderSlice(word))
  ];
  const isMalformed = others.length > 0 || sources.length > 1;
  if (isMalformed) {
    reader.expected("an image, a slice / width / outset, and a repeat");
    return [];
  }

  const values = [
    [BorderImageLonghand.SOURCE, sources, "none"],
    [BorderImageLonghand.SLICE, slices, "100%"],
    [BorderImageLonghand.WIDTH, splitWords(width).filter(word => !isBorderRepeat(word)), "1"],
    [BorderImageLonghand.OUTSET, splitWords(outset).filter(word => !isBorderRepeat(word)), "0"],
    [BorderImageLonghand.REPEAT, repeats, "stretch"]
  ] as const;
  return values.map(([property, written, initial]) => longhand({
    declaration,
    property,
    value: written.length === 0 ? initial : written.join(" ")
  }));
}

/** The paint shorthands, which a sheet has already expanded when it reaches a window. */
export function paintShorthandGroups() {
  return [{
    members: [],
    lower: () => [],
    shorthands: new Map<string, Expansion>([
      ...cornerExpansions(),
      ...settledExpansions(),
      ["border-image", expandBorderImage],
      ["clip", expandClip],
      ["mask", expandMask],
      ["outline-width", reworded({
        words: BORDER_WIDTH_WORDS,
        expand: renamed("outline-width")
      })],
      ["pointer-events", expandPointerEvents],
      ["stroke", expandStroke],
      ["stroke-color", expandStroke]
    ])
  } satisfies PropertyGroup];
}
