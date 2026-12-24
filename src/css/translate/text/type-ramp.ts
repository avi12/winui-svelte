import type { ExpansionInput } from "#src/css/translate/engine/property-kit.js";
import { longhand } from "#src/css/translate/shorthand/shorthands.js";
import { parseVariable } from "#src/css/parse/math/values.js";
import { expandFontShorthand } from "./build/font-shorthand.ts";
import { isTypeRamp, typeRampSteps } from "./build/type-steps.ts";

/**
 * `font: var(--type-title)`: a step of WinUI's type ramp, as the font size
 * resource and the weight of the step's TextBlock style. Any other value is
 * the `font` shorthand.
 */
export function expandTypeRamp(input: ExpansionInput) {
  const { declaration, reader } = input;
  if (!isTypeRamp(declaration.value)) {
    return expandFontShorthand(input);
  }

  const name = parseVariable(declaration.value.trim())?.name;
  const steps = typeRampSteps();
  const step = steps.find(({ property }) => property === name);
  if (!step) {
    reader.error(`font: ${name} is not a step of WinUI's type ramp; write one of ${steps.map(({ property }) => `var(${property})`).join(", ")}`);
    return [];
  }

  return [
    longhand({
      declaration,
      property: "font-size",
      value: `var(${step.size})`
    }),
    longhand({
      declaration,
      property: "font-weight",
      value: step.weight
    })
  ];
}
