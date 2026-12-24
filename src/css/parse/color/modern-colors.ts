import { replaceCalls } from "#src/css/parse/syntax/calls.js";
import { parseColor } from "./colors.ts";
import { spellCss, spellXaml } from "./functions/color-functions.ts";
import { readColor } from "./read-color.ts";
import { settleGradients } from "#src/css/parse/gradient/settle/settle.js";

const COLOR_CALL = /(?<![\w-])(?:oklch|oklab|lch|lab|hwb|color-mix|contrast-color|color|rgba?|hsla?)\(/giu;

/** The color a token names, in sRGB as XAML spells it; null when it cannot be read. */
export function resolveModernColor({ token }: { token: string }) {
  const color = readColor(token);
  return color === null ? null : spellXaml(color);
}

function withoutColorCalls(value: string) {
  return replaceCalls({
    value,
    pattern: COLOR_CALL,
    replace(call) {
      const color = parseColor(call) === null ? readColor(call) : null;
      return color === null ? null : spellCss(color);
    }
  });
}

/**
 * A declaration value with every color function in it that a property's own
 * parser does not read replaced by the sRGB color it comes to, and every
 * gradient by one that WinUI draws as CSS means it (`settleGradients`). What
 * cannot be read is left as written, for that parser to report.
 */
export function resolveModernColors({ value }: { value: string }) {
  return settleGradients({
    value,
    rest: withoutColorCalls
  });
}
