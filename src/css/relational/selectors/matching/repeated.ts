import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import { matchOf, when } from "./formula.ts";

// Places among the items of an `{#each}`: which item an element is in is a
// number the markup already has, so the build writes the question as an
// expression of it and the class it turns on is asked for like any other.

const CLASS_PREFIX = "wse-";

/** The places `step * n + offset`, for each n from 0. */
export interface Nth {
  readonly step: number;
  readonly offset: number;
}

/** A match that holds for the items an expression is true for. */
export function computedMatch({ element, expression }: {
  element: TemplateElement;
  expression: string;
}) {
  const { computedClasses } = element;
  const known = [...computedClasses].find(([, written]) => written === expression)?.[0];
  const name = known ?? `${CLASS_PREFIX}${computedClasses.size + 1}`;
  computedClasses.set(name, expression);
  return when([[{
    source: element,
    within: element,
    tests: [{
      isClass: true,
      name,
      isNot: false
    }],
    isNone: false
  }]]);
}

function isWhole(value: number) {
  return Number.isInteger(value) && value >= 0;
}

function plus({ index, stride, constant }: {
  index: string;
  stride: number;
  constant: number;
}) {
  const scaled = stride === 1 ? index : `${stride} * ${index}`;
  return constant === 0 ? scaled : `${scaled} + ${constant}`;
}

/**
 * Whether an element is in one of the places, when the item with index 0 puts
 * it at `first` and each next one `stride` further.
 */
export function placeInItems({ element, nth: { step, offset }, first, stride, index }: {
  element: TemplateElement;
  nth: Nth;
  first: number;
  stride: number;
  /** The item's index, counted from the end the places are. */
  index: string;
}) {
  const constant = first - offset;
  const isOnePlace = step === 0;
  if (isOnePlace) {
    const item = -constant / stride;
    return isWhole(item) ? computedMatch({
      element,
      expression: `${index} === ${item}`
    }) : matchOf(false);
  }

  const distance = plus({
    index,
    stride,
    constant
  });
  const isSameForAll = stride % step === 0;
  const isNever = isSameForAll && constant % step !== 0;
  if (isNever) {
    return matchOf(false);
  }

  const isAlwaysAhead = step > 0 && constant >= 0;
  const conditions = [
    ...isSameForAll ? [] : [`(${distance}) % ${Math.abs(step)} === 0`],
    ...isAlwaysAhead ? [] : [`${distance} ${step > 0 ? ">=" : "<="} 0`]
  ];
  return conditions.length === 0 ? matchOf(true) : computedMatch({
    element,
    expression: conditions.join(" && ")
  });
}
