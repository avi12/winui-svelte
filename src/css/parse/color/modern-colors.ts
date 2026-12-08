import type { VariableLookup } from "./color-functions.ts";
import type { Color } from "./color-spaces.ts";
import { FUNCTION, functionColor, plainColor, spell } from "./color-functions.ts";
import { mixed } from "./color-mix.ts";
import { matchingParenthesis } from "#src/css/parse/syntax/split.js";

export { type VariableLookup } from "./color-functions.ts";

const MODERN_CALL = /(?<![\w-])(?:oklch|oklab|lch|lab|hwb|color-mix|(?:rgba?|hsla?)(?=\(\s*from\s))\(/giu;

/** What nested colors are read with: the sheet's custom properties, and this resolution again. */
export interface Resolver {
  lookup: VariableLookup;
  color(token: string): Color | null;
}

function createResolver(lookup: VariableLookup) {
  const resolver: Resolver = {
    lookup,
    color: token => colorOf({
      token,
      resolver
    })
  };
  return resolver;
}

function colorOf({ token, resolver }: {
  token: string;
  resolver: Resolver;
}) {
  const match = FUNCTION.exec(token.trim());
  const name = match?.[1]?.toLowerCase() ?? "";
  const body = match?.[2] ?? "";
  const isMix = name === "color-mix";
  const modern = isMix ? mixed({
    body,
    resolver
  }) : functionColor({
    name,
    body,
    resolver
  });
  return modern ?? plainColor(token);
}

/**
 * A color as XAML spells it, for the CSS Color 4 functions (`oklch()`, `oklab()`,
 * `lab()`, `lch()`, `hwb()`), `color-mix()` in any of srgb, srgb-linear, xyz,
 * lab, lch, oklab, oklch, hsl and hwb (with a hue interpolation method), and
 * relative colors (`rgb(from var(--c) r g b / 0.5)`), whose origin is a color or
 * a `var()` of `lookup`; and for every color `parseColor` reads. Null when the
 * token is none of them or cannot be read.
 */
export function resolveModernColor({ token, lookup = new Map() }: {
  token: string;
  lookup?: VariableLookup;
}) {
  const color = createResolver(lookup).color(token);
  return color === null ? null : spell(color);
}

/**
 * A declaration value with every modern color function in it replaced by the
 * sRGB color it comes to; one that cannot be read is left as written, for the
 * property's own parser to report.
 */
export function resolveModernColors({ value, lookup = new Map() }: {
  value: string;
  lookup?: VariableLookup;
}) {
  let result = "";
  let index = 0;
  for (const match of value.matchAll(MODERN_CALL)) {
    const isInsideEarlier = match.index < index;
    const end = isInsideEarlier ? value.length : matchingParenthesis({
      text: value,
      open: match.index + match[0].length - 1
    });
    const isUnclosed = end >= value.length;
    if (isUnclosed) {
      continue;
    }

    const call = value.slice(match.index, end + 1);
    result += value.slice(index, match.index) + (resolveModernColor({
      token: call,
      lookup
    }) ?? call);
    index = end + 1;
  }

  return result + value.slice(index);
}
