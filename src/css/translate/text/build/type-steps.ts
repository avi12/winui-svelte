import { customPropertyOf, resourceNameOf } from "#src/css/runtime/sheets/resources.js";
import { parseVariable } from "#src/css/parse/math/values.js";

const RAMP_PREFIX = "--type-";
const REGULAR = "normal";
const SEMI_BOLD = "600";

interface TypeStep {
  readonly weight: string;
  readonly pixels: number;
}

// WinUI's type ramp (generic.xaml's TextBlock styles), each step as
// `var(--type-<step>)` names it, with its style's weight; its size is the
// step's `<Step>TextBlockFontSize` resource, so it follows WinUI's. The px are
// what that resource holds, for what the build works out from a size.
const TYPE_RAMP: ReadonlyMap<string, TypeStep> = new Map([
  ["caption", {
    weight: REGULAR,
    pixels: 12
  }],
  ["body", {
    weight: REGULAR,
    pixels: 14
  }],
  ["body-strong", {
    weight: SEMI_BOLD,
    pixels: 14
  }],
  ["body-large", {
    weight: REGULAR,
    pixels: 18
  }],
  ["subtitle", {
    weight: SEMI_BOLD,
    pixels: 20
  }],
  ["title", {
    weight: SEMI_BOLD,
    pixels: 28
  }],
  ["title-large", {
    weight: SEMI_BOLD,
    pixels: 40
  }],
  ["display", {
    weight: SEMI_BOLD,
    pixels: 68
  }]
]);

/** The steps of WinUI's type ramp: the custom property that names each, its size resource and what that holds. */
export function typeRampSteps() {
  return [...TYPE_RAMP].map(([step, { weight, pixels }]) => {
    const name = resourceNameOf(step);
    return {
      property: `${RAMP_PREFIX}${step}`,
      size: customPropertyOf(`${name}TextBlockFontSize`),
      weight,
      pixels
    };
  });
}

/** The px of a step, by its own name (`--type-title`) or its size resource's; null for any other custom property. */
export function fontSizeOfResource(name: string) {
  return typeRampSteps().find(({ property, size }) => property === name || size === name)?.pixels ?? null;
}

/** Whether a `font` value names a step of the type ramp. */
export function isTypeRamp(value: string) {
  return parseVariable(value.trim())?.name.startsWith(RAMP_PREFIX) === true;
}
