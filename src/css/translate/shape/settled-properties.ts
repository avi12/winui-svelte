import type { ExpansionInput } from "#src/css/translate/engine/property-kit.js";

// Properties of which WinUI always does one thing. The words that ask for it
// are taken, and nothing of them reaches a window; the others are refused, with
// the reason in src/css/translate/unsupported/paint-reasons.ts.

const SETTLED: readonly (readonly [string, readonly string[]])[] = [
  ["image-rendering", ["auto", "smooth"]],
  ["image-orientation", ["from-image"]],
  ["vector-effect", ["none"]],
  ["color-interpolation", ["auto", "srgb"]],
  ["dynamic-range-limit", ["standard"]]
];

function expandSettled(words: readonly string[]) {
  return ({ declaration, reader }: ExpansionInput) => {
    const isSettled = words.includes(declaration.value.trim().toLowerCase());
    if (!isSettled) {
      reader.expected(`one of ${words.join(", ")}`);
    }

    return [];
  };
}

/** The expansions of the properties WinUI has one behavior for: to nothing. */
export function settledExpansions() {
  return SETTLED.map(([property, words]) => [property, expandSettled(words)] as const);
}
