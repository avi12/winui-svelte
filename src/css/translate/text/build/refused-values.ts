import { parsePercent } from "#src/css/parse/math/values.js";
import type { Expansion, ExpansionInput } from "#src/css/translate/engine/property-kit.js";

// Values with no name to list among the reasons: a string, a percentage.

interface Refusal {
  isRefused(value: string): boolean;
  readonly reason: string;
}

const STRING = /["']/u;
const WHOLE = 1;

function isShare(value: string) {
  const share = parsePercent(value);
  return share !== null && share !== WHOLE;
}

const REFUSALS: readonly (readonly [string, Refusal])[] = [
  ["text-overflow", {
    isRefused: value => STRING.test(value),
    reason: "WinUI ends a cut text with an ellipsis of its own; write ellipsis or clip"
  }],
  ["text-size-adjust", {
    isRefused: isShare,
    reason: "WinUI follows the text size of Windows or leaves the text as it is; write auto or none"
  }]
];

function expansionOf({ isRefused, reason }: Refusal) {
  return ({ declaration, reader }: ExpansionInput) => {
    const value = declaration.value.trim();
    if (isRefused(value)) {
      reader.error(`${declaration.property}: ${value} has no WinUI meaning (${reason})`);
      return [];
    }

    return [declaration];
  };
}

/** The properties that refuse a kind of value with the reason WinUI has none of it. */
export const refusingExpansions = new Map<string, Expansion>(REFUSALS.map(([property, refusal]) => [property, expansionOf(refusal)]));
