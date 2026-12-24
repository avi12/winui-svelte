import { splitCommas } from "#src/css/parse/syntax/split.js";
import { replaceCalls } from "#src/css/parse/syntax/calls.js";

// CSS `env()`. A window is a whole rectangle: no notch cuts into it, no fold
// divides it and no keyboard is drawn over it as part of the page, so those
// insets are zero. Every other name (`titlebar-area-*`, `viewport-segment-*`) is
// one this environment does not define, for which CSS takes the fallback.

const ENVIRONMENT_CALL = /(?<![\w-])env\(/giu;
const BODY = /^env\((?<body>.*)\)$/isu;
const ZERO_INSETS = /^(?:safe-area(?:-max)?-inset|keyboard-inset)-(?:top|right|bottom|left|width|height)$/u;
// WinUI scales text itself, by the user's setting, so a font size is not to be multiplied again
const TEXT_SCALE = "preferred-text-scale";

function valueOf(name: string) {
  const isZero = ZERO_INSETS.test(name);
  if (isZero) {
    return "0px";
  }

  return name === TEXT_SCALE ? "1" : null;
}

/**
 * Replaces each `env(name, fallback)` in a value: a safe-area or keyboard inset
 * by `0px`, the text scale by `1`, and any other name by its fallback. One with
 * no fallback stays, for its reason to be reported.
 */
export function replaceEnvironmentVariables(value: string) {
  const replaced: string = replaceCalls({
    value,
    pattern: ENVIRONMENT_CALL,
    replace(call) {
      const [names = "", ...fallback] = splitCommas(BODY.exec(call)?.groups?.["body"] ?? "");
      const [name = ""] = names.split(/\s+/u);
      const known = valueOf(name);
      const hasFallback = fallback.length > 0;
      const isLeft = known === null && !hasFallback;
      return isLeft ? null : known ?? replaceEnvironmentVariables(fallback.join(", "));
    }
  });
  return replaced;
}
