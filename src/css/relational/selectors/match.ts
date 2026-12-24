import type { Compound } from "#src/css/parse/selectors/complex-selector.js";
import { MatchKind } from "./matching/formula.ts";
import type { Match } from "./matching/formula.ts";
import { matches } from "./matching/matches.ts";
import type { TemplateElement } from "./template-elements.ts";
import { UnresolvableSelector } from "./unresolvable.ts";

export { UnresolvableSelector };

// Why a match is not settled by the markup alone, or null when it is.
function openReason({ element, match }: {
  element: TemplateElement;
  match: Match;
}) {
  if (match.kind === MatchKind.MAYBE) {
    return match.reason;
  }

  if (match.kind !== MatchKind.WHEN) {
    return null;
  }

  const [ask] = match.alternatives.flat();
  const [test] = ask?.tests ?? [];
  const source = `<${ask?.source.name ?? element.name}>`;
  if (test === undefined) {
    return `${source} is there only sometimes ({#if}, {#each}), so it cannot be told at build time`;
  }

  if (ask?.source.computedClasses.has(test.name) === true) {
    return `${source} is one of an {#each}'s items, so its position is not fixed`;
  }

  return test.isClass ? `${source} has its class set by an expression, a class: directive or a spread, so .${test.name} cannot be told at build time` : `${source} is :${test.name} only in the running window`;
}

// A component with a class only an expression knows: what these matches decide is about elements the file writes.
function isUnknownInstance({ element, match }: {
  element: TemplateElement;
  match: Match;
}) {
  const asks = match.kind === MatchKind.WHEN ? match.alternatives.flat() : [];
  return element.isInstance && asks.length > 0 && asks.every(({ source, tests }) => source === element && tests.every(({ isClass }) => isClass));
}

/**
 * The elements a complex selector styles whatever happens in the window; a
 * component whose class an expression sets is not among them.
 * Throws UnresolvableSelector where the markup alone does not decide (a state,
 * a class set by an expression, siblings in an `{#each}`, a `:has()` of content
 * that is only sometimes there).
 */
export function matchingElements({ compounds, elements }: {
  compounds: readonly Compound[];
  elements: readonly TemplateElement[];
}) {
  const matched = [...matches({
    compounds,
    elements
  })].filter(([element, match]) => !isUnknownInstance({
    element,
    match
  }));
  for (const [element, match] of matched) {
    const reason = openReason({
      element,
      match
    });
    const isOpen = reason !== null;
    if (isOpen) {
      throw new UnresolvableSelector(reason);
    }
  }

  return matched.map(([element]) => element);
}
