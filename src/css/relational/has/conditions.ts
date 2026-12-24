import { conditionClass, elementClass, HasMarker } from "#src/css/parse/selectors/has-markers.js";
import type { MarkedAsk } from "#src/css/parse/selectors/has-markers.js";
import { escapeName } from "#src/css/parse/selectors/parts/selector-text.js";
import { pseudoClassOf } from "#src/css/parse/selectors/parts/state-names.js";
import { type Context, generatedName, give } from "#src/css/relational/selectors/context.js";
import { type Ask, type Match, MatchKind, type Test } from "#src/css/relational/selectors/matching/formula.js";
import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import { UnresolvableSelector } from "#src/css/relational/selectors/unresolvable.js";
import { isControlState } from "#src/css/translate/state/control-states.js";

// What the running window decides about a match, written into the component:
// the states and classes of the styled element itself stay on the selector
// (`.wsc-1:hover`), and what is asked of another element becomes a class the
// window gives the styled one while the condition holds (`wsh-on-1`).

/** A selector's elements that share what is asked of themselves. */
interface Group {
  readonly suffix: string;
  /** The elements it styles whatever other elements do. */
  readonly always: Set<TemplateElement>;
  /** The elements it styles while other elements are as asked, with the alternatives. */
  readonly sometimes: Map<TemplateElement, (readonly Ask[])[]>;
}

function testText({ isClass, name, isNot }: Test) {
  const text = isClass ? `.${escapeName(name)}` : pseudoClassOf(name);
  return isNot ? `:not(${text})` : text;
}

function isContradicted({ test, tests }: {
  test: Test;
  tests: readonly Test[];
}) {
  return tests.some(other => other.name === test.name && other.isClass === test.isClass && other.isNot !== test.isNot);
}

// What the element itself is asked, as the end of its selector; null when it can never be that.
function suffixOf(tests: readonly Test[]) {
  const isImpossible = tests.some(test => isContradicted({
    test,
    tests
  }));
  const texts = new Set([...tests.filter(({ isClass }) => isClass), ...tests.filter(({ isClass }) => !isClass)].map(testText));
  return isImpossible ? null : [...texts].join("");
}

function isOwn({ ask, element }: {
  ask: Ask;
  element: TemplateElement;
}) {
  return ask.source === element && ask.within === element;
}

// The places among an {#each}'s items that are asked, each a class the element is given while it is in one.
function compute({ context, asks }: {
  context: Context;
  asks: readonly Ask[];
}) {
  for (const { source, tests } of asks) {
    for (const { name } of tests.filter(test => source.computedClasses.has(test.name))) {
      context.computed.set(source, new Set([...context.computed.get(source) ?? [], name]));
    }
  }
}

function groupsOf({ context, matched }: {
  context: Context;
  matched: ReadonlyMap<TemplateElement, Match>;
}) {
  const groups = new Map<string, Group>();
  for (const [element, match] of matched) {
    for (const asks of match.kind === MatchKind.WHEN ? match.alternatives : [[]]) {
      const own = asks.filter(ask => isOwn({
        ask,
        element
      }));
      const others = asks.filter(ask => !own.includes(ask));
      const suffix = suffixOf(own.flatMap(({ tests }) => tests));
      const isImpossible = suffix === null;
      if (isImpossible) {
        continue;
      }

      compute({
        context,
        asks
      });

      const group: Group = groups.get(suffix) ?? {
        suffix,
        always: new Set(),
        sometimes: new Map()
      };
      groups.set(suffix, group);
      const isAlways = others.length === 0;
      if (isAlways) {
        group.always.add(element);
      } else {
        group.sometimes.set(element, [...group.sometimes.get(element) ?? [], others]);
      }
    }
  }

  return [...groups.values()];
}

function markedOf({ context, element }: {
  context: Context;
  element: TemplateElement;
}) {
  const isForeign = element.tag === null;
  if (isForeign) {
    throw new UnresolvableSelector(`<${element.name}> is a component of the app's, whose state and content this file does not see: put the class on an element inside or around it`);
  }

  const marked = context.marked.get(element) ?? {
    number: context.marked.size + 1,
    states: new Set<string>(),
    within: new Set<number>()
  };
  context.marked.set(element, marked);
  return marked;
}

function markedAsk({ context, ask }: {
  context: Context;
  ask: Ask;
}) {
  const within = markedOf({
    context,
    element: ask.within
  }).number;
  const source = markedOf({
    context,
    element: ask.source
  });
  source.within.add(within);
  for (const { isClass, name } of ask.tests) {
    if (!isClass) {
      source.states.add(name);
    }
  }

  return {
    element: source.number,
    within,
    tests: ask.tests,
    isNone: ask.isNone
  } satisfies MarkedAsk;
}

function asksControlState(alternatives: readonly (readonly Ask[])[]) {
  return alternatives.flat().some(({ tests }) => tests.some(({ isClass, name }) => !isClass && isControlState(name)));
}

function conditionalSelector({ context, key, group }: {
  context: Context;
  key: string;
  group: Group;
}) {
  const name = generatedName({
    context,
    key: `${key}|${group.suffix}|when`
  });
  const isExtended = [...group.sometimes.values()].some(asksControlState);
  const on = `${isExtended ? HasMarker.ON_CONTROL_STATE : HasMarker.ON}${context.names.size}`;
  for (const [element, alternatives] of group.sometimes) {
    const condition = conditionClass({
      on,
      alternatives: alternatives.map(asks => asks.map(ask => markedAsk({
        context,
        ask
      })))
    });
    for (const each of [name, condition]) {
      give({
        context,
        element,
        name: each
      });
    }
  }

  return `.${name}:global(.${on})${group.suffix}`;
}

/**
 * Gives the elements a selector matches their generated classes, and returns
 * the selectors that name those classes, any of which styles an element.
 */
export function selectorsFor({ context, key, matched }: {
  context: Context;
  key: string;
  matched: ReadonlyMap<TemplateElement, Match>;
}) {
  const undecided = [...matched.values()].find(match => match.kind === MatchKind.MAYBE);
  const isUndecided = undecided?.kind === MatchKind.MAYBE;
  if (isUndecided) {
    throw new UnresolvableSelector(undecided.reason);
  }

  const groups = groupsOf({
    context,
    matched
  });
  const isUnmatched = groups.length === 0;
  if (isUnmatched) {
    return [`.${generatedName({
      context,
      key
    })}`];
  }

  return groups.flatMap(group => {
    const plain = [...group.always].map(element => {
      const name = generatedName({
        context,
        key: `${key}|${group.suffix}`
      });
      give({
        context,
        element,
        name
      });
      return `.${name}${group.suffix}`;
    });
    const isConditional = group.sometimes.size > 0;
    return [...plain.slice(0, 1), ...isConditional ? [conditionalSelector({
      context,
      key,
      group
    })] : []];
  });
}

/** Gives each element other elements ask about the class that says so. */
export function giveMarkers(context: Context) {
  for (const [element, { number, states, within }] of context.marked) {
    give({
      context,
      element,
      name: elementClass({
        number,
        states: [...states],
        within: [...within]
      })
    });
  }
}
