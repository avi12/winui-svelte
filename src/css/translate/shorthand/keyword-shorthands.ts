import type { ExpansionInput } from "#src/css/translate/engine/property-kit.js";
import { splitSlash, splitWords } from "#src/css/parse/math/values.js";
import { CORNERS, SIDES } from "#src/css/translate/layout/box-properties.js";
import { displayWord } from "#src/css/translate/layout/display-words.js";
import { Reader } from "#src/css/parse/syntax/reader.js";
import { BORDER_WIDTH_WORDS } from "./line-shorthands.ts";
import { renamed } from "./logical-shorthands.ts";
import { reworded } from "./reworded.ts";
import { expandBox, expandPair, longhand } from "./shorthands.ts";

// The keywords the build says in the words the property table reads, so a
// window carries no table of them.

const NO_GAP: ReadonlyMap<string, string> = new Map([["normal", "0"]]);
const Z_INDEX_WORDS: ReadonlyMap<string, string> = new Map([["auto", "0"]]);
// `overlay` was `auto` with bars that take no room, which is how every WinUI scroll bar is drawn.
const OVERFLOW_WORDS: ReadonlyMap<string, string> = new Map([["overlay", "auto"]]);
const FLOW_WORDS: readonly (readonly [string, string])[] = [
  ["self-start", "start"],
  ["self-end", "end"],
  ["flow-start", "start"],
  ["flow-end", "end"]
];
/**
 * The keywords of an alignment in its cell that are another one here: there is
 * one writing mode, and WinUI lets what is bigger than its cell overflow both
 * ways, which is what `unsafe` asks for.
 */
export const ALIGNMENT_WORDS: ReadonlyMap<string, string> = new Map([...FLOW_WORDS, ["unsafe", ""]]);
/** The same for the space around the content: the tracks that make it never go below 0, which is `safe`. */
export const CONTENT_WORDS: ReadonlyMap<string, string> = new Map([...FLOW_WORDS, ["safe", ""]]);
const GAPS = ["row-gap", "column-gap"] as const;
const OVERFLOWS = ["overflow-x", "overflow-y"] as const;
const SELVES = ["align-self", "justify-self"] as const;
const BORDER_LINES = ["color", "style"];

function same(property: string) {
  return renamed(property);
}

function pair(names: readonly [string, string]) {
  return ({ declaration, reader }: ExpansionInput) => expandPair({
    declaration,
    reader,
    names
  });
}

function sides(template: (side: string) => string) {
  return ({ declaration, reader }: ExpansionInput) => expandBox({
    declaration,
    reader,
    names: SIDES,
    template
  });
}

// One color or style is the whole border's; several are one for each side.
function expandBorderLine({ declaration, reader }: ExpansionInput) {
  const { property } = declaration;
  const words = reader.words;
  const isOne = words.every(word => word === words[0]);
  const part = property.slice(property.lastIndexOf("-") + 1);
  return isOne ? [longhand({
    declaration,
    property,
    value: words[0] ?? declaration.value
  })] : sides(side => `border-${side}-${part}`)({
    declaration,
    reader
  });
}

// `10px / 10px` is a circular corner; other radii for the two axes are an ellipse.
function expandRadius({ declaration, reader }: ExpansionInput) {
  const [horizontal = "", vertical = horizontal, ...rest] = splitSlash(declaration.value);
  const isCircular = rest.length === 0 && splitWords(horizontal).join(" ") === splitWords(vertical).join(" ");
  if (!isCircular) {
    reader.error("border-radius: a / b has no WinUI meaning (a CornerRadius is a circle; clip-path: ellipse() cuts an ellipse)");
    return [];
  }

  const circular = {
    ...declaration,
    value: horizontal
  };
  return expandBox({
    declaration: circular,
    reader: new Reader(circular, reader.options),
    names: CORNERS,
    template: name => `border-${name}-radius`
  });
}

/** The expansions of properties whose keywords the build says another way. */
export function keywordExpansions() {
  return [
    ["border-width", reworded({
      words: BORDER_WIDTH_WORDS,
      expand: sides(side => `border-${side}-width`)
    })] as const,
    ...SIDES.map(side => [`border-${side}-width`, reworded({
      words: BORDER_WIDTH_WORDS,
      expand: same(`border-${side}-width`)
    })] as const),
    ...BORDER_LINES.map(part => [`border-${part}`, expandBorderLine] as const),
    ["border-radius", expandRadius] as const,
    ["gap", reworded({
      words: NO_GAP,
      expand: pair(GAPS)
    })] as const,
    ...GAPS.map(property => [property, reworded({
      words: NO_GAP,
      expand: same(property)
    })] as const),
    ["overflow", reworded({
      words: OVERFLOW_WORDS,
      expand: pair(OVERFLOWS)
    })] as const,
    ...OVERFLOWS.map(property => [property, reworded({
      words: OVERFLOW_WORDS,
      expand: same(property)
    })] as const),
    ["place-self", reworded({
      words: ALIGNMENT_WORDS,
      expand: pair(SELVES)
    })] as const,
    ...SELVES.map(property => [property, reworded({
      words: ALIGNMENT_WORDS,
      expand: same(property)
    })] as const),
    ["z-index", reworded({
      words: Z_INDEX_WORDS,
      expand: same("z-index")
    })] as const,
    ["display", ({ declaration }: ExpansionInput) => [longhand({
      declaration,
      property: "display",
      value: displayWord(declaration.value)
    })]] as const
  ];
}
