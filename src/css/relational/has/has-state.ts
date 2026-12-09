import { candidatesOf, hasArguments, hasUnseenContent } from "./has-argument.ts";
import { matchingElements } from "#src/css/relational/selectors/match.js";
import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import { UnresolvableSelector } from "#src/css/relational/selectors/unresolvable.js";
import type { Compound, PseudoClass } from "#src/css/parse/selectors/complex-selector.js";
import { HasMarker } from "#src/css/parse/selectors/has-markers.js";

function argumentsOf({ name, argument }: PseudoClass) {
  return name === "has" ? hasArguments(argument ?? "") : [];
}

function isStateHas(pseudoClass: PseudoClass) {
  return argumentsOf(pseudoClass).some(({ state }) => state !== null);
}

/** Whether the styled element of a selector has a `:has()` that asks for a state, which only the window can tell. */
export function hasStateArgument(compounds: readonly Compound[]) {
  return compounds.at(-1)?.pseudoClasses.some(isStateHas) === true;
}

// The descendants of `owner` whose state turns the rule on, each with that state.
function sourcesOf({ owner, wanted, elements }: {
  owner: TemplateElement;
  wanted: ReturnType<typeof hasArguments>;
  elements: readonly TemplateElement[];
}) {
  return wanted.flatMap(({ isChildOnly, compound, state }) => {
    if (state === null) {
      throw new UnresolvableSelector("a :has() list that asks for a state must ask for one in every selector");
    }

    const isUnseen = hasUnseenContent({
      element: owner,
      elements,
      isChildOnly
    });
    if (isUnseen) {
      throw new UnresolvableSelector(`<${owner.name}> renders a component, a snippet or other markup this file does not write, whose state :has() cannot hear`);
    }

    const candidates = candidatesOf({
      element: owner,
      elements,
      isChildOnly
    });
    const matched = new Set(matchingElements({
      compounds: [compound],
      elements: candidates
    }));
    return [...matched].map(element => {
      if (element.isInstance) {
        throw new UnresolvableSelector(`<${element.name}> is a component, whose state :has() cannot hear`);
      }

      return {
        element,
        state
      };
    });
  });
}

/**
 * The elements a selector with a stateful `:has()` styles and the descendants
 * it listens to, with the classes each is given. Throws UnresolvableSelector
 * where the markup does not decide.
 */
export function resolveStateHas({ compounds, elements, number }: {
  compounds: readonly Compound[];
  elements: readonly TemplateElement[];
  number: number;
}) {
  const subject = compounds.at(-1);
  const stateful = subject?.pseudoClasses.filter(isStateHas) ?? [];
  const [has] = stateful;
  const isOne = subject !== undefined && has !== undefined && stateful.length === 1;
  if (!isOne) {
    throw new UnresolvableSelector("only one :has() of a selector can ask for a state");
  }

  const owners = matchingElements({
    compounds: [...compounds.slice(0, -1), {
      ...subject,
      pseudoClasses: subject.pseudoClasses.filter(pseudoClass => pseudoClass !== has)
    }],
    elements
  });
  const wanted = argumentsOf(has);
  const sources = owners.flatMap(owner => {
    if (owner.isInstance) {
      throw new UnresolvableSelector(`<${owner.name}> is a component, which cannot take the class of a :has()`);
    }

    return sourcesOf({
      owner,
      wanted,
      elements
    });
  });
  return {
    owners,
    classes: [
      ...owners.map(element => ({
        element,
        name: `${HasMarker.OWNER}${number}`
      })),
      ...sources.map(({ element, state }) => ({
        element,
        name: `${HasMarker.SOURCE}${state}-${number}`
      }))
    ],
    on: `${HasMarker.ON}${number}`
  };
}
