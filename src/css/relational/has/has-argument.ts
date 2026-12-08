import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import { UnresolvableSelector } from "#src/css/relational/selectors/unresolvable.js";
import {
  Combinator,
  parseComplexSelector,
  splitSelectorList,
  STATE_PSEUDO_CLASSES
} from "#src/css/parse/selectors/complex-selector.js";
import type { Compound } from "#src/css/parse/selectors/complex-selector.js";

/** One selector of a `:has()` list: what to find, where, and the state it asks of it. */
interface HasArgument {
  /** Whether only a child counts (`:has(> .item)`), not any descendant. */
  isChildOnly: boolean;
  /** The type and classes, without the state. */
  compound: Compound;
  state: string | null;
}

function argumentOf(selector: string) {
  const isChildOnly = selector.startsWith(Combinator.CHILD);
  const isSibling = selector.startsWith(Combinator.NEXT_SIBLING) || selector.startsWith(Combinator.LATER_SIBLING);
  const parsed = parseComplexSelector(isChildOnly ? selector.slice(1) : selector);
  const [compound] = parsed.isValid ? parsed.compounds : [];
  const isSingle = !isSibling && parsed.isValid && parsed.compounds.length === 1 && compound !== undefined;
  if (!isSingle) {
    throw new UnresolvableSelector(`":has(${selector})" has no WinUI meaning: write one compound (a type and classes, with at most one state), alone or after ">"; siblings and chains are not resolved`);
  }

  const states = compound.pseudoClasses.filter(({ name }) => STATE_PSEUDO_CLASSES.has(name));
  const hasOther = states.length !== compound.pseudoClasses.length || states.length > 1;
  if (hasOther) {
    throw new UnresolvableSelector(`":has(${selector})" has no WinUI meaning: inside :has() only one state and no other pseudo-class`);
  }

  return {
    isChildOnly,
    compound: {
      ...compound,
      pseudoClasses: []
    },
    state: states[0]?.name ?? null
  } satisfies HasArgument;
}

/** The selectors of a `:has()` list, read; throws UnresolvableSelector for a form that is not resolved. */
export function hasArguments(argument: string) {
  return splitSelectorList(argument).map(selector => argumentOf(selector.trim()));
}

/** The elements written inside `element` that the argument may look at: its children, or every descendant. */
export function candidatesOf({ element, elements, isChildOnly }: {
  element: TemplateElement;
  elements: readonly TemplateElement[];
  isChildOnly: boolean;
}) {
  return elements.filter(candidate => {
    for (let ancestor = candidate.parent; ancestor !== null; ancestor = isChildOnly ? null : ancestor.parent) {
      if (ancestor === element) {
        return true;
      }
    }

    return false;
  });
}

/** Whether the element is there whenever `container` is: no block or component between them. */
export function isAlwaysInside({ element, container }: {
  element: TemplateElement;
  container: TemplateElement;
}) {
  let current = element;
  while (current !== container) {
    const { parent } = current;
    const isFixed = parent !== null && current.level === parent.childLevel && (parent === container || !parent.isInstance);
    if (!isFixed) {
      return false;
    }

    current = parent;
  }

  return true;
}

/** Whether something inside the element renders markup this component does not write. */
export function hasUnseenContent({ element, elements, isChildOnly }: {
  element: TemplateElement;
  elements: readonly TemplateElement[];
  isChildOnly: boolean;
}) {
  const containers = isChildOnly ? [element] : [element, ...candidatesOf({
    element,
    elements,
    isChildOnly
  })];
  return containers.some(({ childLevel }) => childLevel.hasOpaque || childLevel.hasNestedOpaque);
}
