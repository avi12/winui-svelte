import type { ExpansionInput } from "#src/css/translate/engine/property-kit.js";
import { expandPair, longhand } from "./shorthands.ts";
import { BORDER_WIDTH_WORDS, expandBorder } from "./line-shorthands.ts";
import { reworded } from "./reworded.ts";

// WinUI lays out left to right and top to bottom, and mirrors what is inside an
// element with `direction: rtl` itself: Left is the inline start in both, so each
// logical property is the physical one below whatever the direction.

const SIDES: readonly (readonly [string, string])[] = [
  ["inline-start", "left"],
  ["inline-end", "right"],
  ["block-start", "top"],
  ["block-end", "bottom"]
];
const PAIRS: readonly (readonly [string, readonly [string, string]])[] = [
  ["inline", ["left", "right"]],
  ["block", ["top", "bottom"]]
];
const SIZES: readonly (readonly [string, string])[] = [
  ["inline-size", "width"],
  ["block-size", "height"]
];
const CORNERS: readonly (readonly [string, string])[] = [
  ["start-start", "top-left"],
  ["start-end", "top-right"],
  ["end-end", "bottom-right"],
  ["end-start", "bottom-left"]
];
const OVERFLOWS: readonly (readonly [string, string])[] = [
  ["overflow-inline", "overflow-x"],
  ["overflow-block", "overflow-y"]
];
const BOX_PROPERTIES = ["margin", "padding"];
const SIZE_PREFIXES = ["", "min-", "max-"];
const BORDER_PARTS = ["width", "style", "color"];

/** A property that is another one under a logical name. */
export function renamed(property: string) {
  return ({ declaration }: ExpansionInput) => [longhand({
    declaration,
    property,
    value: declaration.value
  })];
}

function paired(names: readonly [string, string]) {
  return ({ declaration, reader }: ExpansionInput) => expandPair({
    declaration,
    reader,
    names
  });
}

function bordered(sideNames: readonly string[]) {
  return ({ declaration, reader }: ExpansionInput) => expandBorder({
    declaration,
    reader,
    sideNames
  });
}

function boxExpansions() {
  return BOX_PROPERTIES.flatMap(box => [
    ...SIDES.map(([logical, physical]) => [`${box}-${logical}`, renamed(`${box}-${physical}`)] as const),
    ...PAIRS.map(([logical, [first, second]]) => (
      [`${box}-${logical}`, paired([`${box}-${first}`, `${box}-${second}`])] as const
    ))
  ]);
}

function borderExpansions() {
  return [
    ...SIDES.map(([logical, physical]) => [`border-${logical}`, bordered([physical])] as const),
    ...PAIRS.map(([logical, sides]) => [`border-${logical}`, bordered(sides)] as const),
    ...BORDER_PARTS.flatMap(part => [
      ...SIDES.map(([logical, physical]) => [`border-${logical}-${part}`, reworded({
        words: BORDER_WIDTH_WORDS,
        expand: renamed(`border-${physical}-${part}`)
      })] as const),
      ...PAIRS.map(([logical, [first, second]]) => [`border-${logical}-${part}`, reworded({
        words: BORDER_WIDTH_WORDS,
        expand: paired([`border-${first}-${part}`, `border-${second}-${part}`])
      })] as const)
    ]),
    ...CORNERS.map(([logical, physical]) => (
      [`border-${logical}-radius`, renamed(`border-${physical}-radius`)] as const
    ))
  ];
}

/** Every logical property as the physical longhands it is. */
export function logicalExpansions() {
  return [
    ...boxExpansions(),
    ...borderExpansions(),
    ...SIDES.map(([logical, physical]) => [`inset-${logical}`, renamed(physical)] as const),
    ...PAIRS.map(([logical, sides]) => [`inset-${logical}`, paired(sides)] as const),
    ...SIZE_PREFIXES.flatMap(prefix => SIZES.map(([logical, physical]) => (
      [`${prefix}${logical}`, renamed(`${prefix}${physical}`)] as const
    ))),
    ...OVERFLOWS.map(([logical, physical]) => [logical, renamed(physical)] as const)
  ];
}
