import type { Variable } from "#src/css/translate/engine/variables.js";
import { environmentQuery } from "#src/css/translate/sheet/translator.js";
import { ColorScheme } from "#src/css/translate/types.js";
import type { Rule } from "#src/css/translate/types.js";
import { carriedName } from "./carried-properties.ts";
import { referencesOf, replaceReferences } from "./references.ts";
import { conditionsKey, everyElement, isImplied, joined } from "./rule-conditions.ts";
import type { RuleConditions } from "./rule-conditions.ts";
import { UnreadableValue } from "#src/css/translate/functions/unreadable-value.js";

// Where a stylesheet declares its custom properties, and what an element that
// a rule styles can have of them: the rule alone, or the rule where another one
// that declares a property applies too.

const MOST_CHOICES = 64;

/** One place that declares custom properties: `:root` in a color scheme, or a rule. */
export interface PropertySource {
  readonly conditions: RuleConditions;
  readonly values: ReadonlyMap<string, string>;
}

/** A rule under some of the conditions its custom properties depend on, and what they then are. */
export interface Choice {
  readonly rule: Rule;
  readonly values: ReadonlyMap<string, string>;
}

const SCHEME_QUERIES: ReadonlyMap<ColorScheme, string> = new Map([
  [ColorScheme.LIGHT, "(prefers-color-scheme: light)"],
  [ColorScheme.DARK, "(prefers-color-scheme: dark)"],
  [ColorScheme.HIGH_CONTRAST, "(forced-colors: active)"]
]);

// The values `:root` has where the schemes hold, each with the others it reads written in: they are the root's, whatever an element makes of them.
function rootValues({ variables, schemes }: {
  variables: readonly Variable[];
  schemes: readonly ColorScheme[];
}) {
  const written = new Map(schemes.flatMap(scheme => variables.filter(variable => variable.scheme === scheme)).map(({ name, value }) => [name, value]));
  return new Map([...written].map(([name, value]) => [name, replaceReferences({
    value,
    valueOf: other => other === name ? null : written.get(other) ?? null,
    isKept: () => true
  })]));
}

// The root's custom properties, then the ones another scheme changes. A window is light where it is not dark, so a light value alone is the plain one.
function rootSources(variables: readonly Variable[]) {
  const withDefault = new Set(variables.filter(({ scheme }) => scheme === ColorScheme.DEFAULT).map(({ name }) => name));
  const placed = variables.map(variable => {
    const isPlainLight = variable.scheme === ColorScheme.LIGHT && !withDefault.has(variable.name);
    return isPlainLight ? {
      ...variable,
      scheme: ColorScheme.DEFAULT
    } : variable;
  });
  const plain = rootValues({
    variables: placed,
    schemes: [ColorScheme.DEFAULT]
  });
  const themed = [...SCHEME_QUERIES].map(([scheme, query]) => {
    const values = rootValues({
      variables: placed,
      schemes: [ColorScheme.DEFAULT, scheme]
    });
    return {
      conditions: everyElement(environmentQuery(query)),
      values: new Map([...values].filter(([name, value]) => plain.get(name) !== value))
    } satisfies PropertySource;
  });
  return [{
    conditions: everyElement(),
    values: plain
  } satisfies PropertySource, ...themed].filter(({ values }) => values.size > 0);
}

function compareRules({ first, second }: {
  first: Rule;
  second: Rule;
}) {
  const layers = [first, second].map(({ layer }) => layer ?? Number.MAX_SAFE_INTEGER);
  return (layers[0] ?? 0) - (layers[1] ?? 0) || first.specificity - second.specificity || first.order - second.order;
}

/** Every place that declares a custom property, the weakest first. */
export function propertySources({ variables, rules }: {
  variables: readonly Variable[];
  rules: readonly Rule[];
}) {
  const declaring = rules.toSorted((first, second) => compareRules({
    first,
    second
  })).flatMap(rule => {
    const values = new Map<string, string>();
    for (const declaration of rule.declarations) {
      const name = carriedName(declaration);
      const isCarried = name !== null;
      if (isCarried) {
        values.set(name, declaration.value);
      }
    }

    return values.size === 0 ? [] : [{
      conditions: rule,
      values
    } satisfies PropertySource];
  });
  return [...rootSources(variables), ...declaring];
}

/** The custom properties a value reads, and the ones their values read. */
export function reachableNames({ value, sources }: {
  value: string;
  sources: readonly PropertySource[];
}) {
  const names = new Set<string>();
  const pending = [...referencesOf(value)];
  for (let name = pending.shift(); name !== undefined; name = pending.shift()) {
    const isKnown = names.has(name);
    if (isKnown) {
      continue;
    }

    names.add(name);
    for (const { values } of sources) {
      pending.push(...referencesOf(values.get(name) ?? ""));
    }
  }

  return [...names];
}

interface Search {
  rule: Rule;
  names: readonly string[];
  sources: readonly PropertySource[];
}

// For each name, the sources its value can come from, weakest first; -1 is none. The first always applies.
function optionsFor({ rule, names, sources }: Search) {
  return names.map(name => {
    const declaring = sources.flatMap((source, index) => (source.values.has(name) ? [{
      index,
      source
    }] : []));
    const always = declaring.findLast(({ source }) => isImplied({
      rule,
      conditions: source.conditions
    }))?.index ?? -1;
    const sometimes = declaring.filter(({ index, source }) => index > always && joined({
      rule,
      conditions: source.conditions
    }) !== null);
    return [always, ...sometimes.map(({ index }) => index)];
  });
}

// Whether a source picked for one name would have won for another name too, which has a weaker one.
function isBeaten({ search: { names, sources }, picked, options }: {
  search: Search;
  picked: readonly number[];
  options: readonly (readonly number[])[];
}) {
  const conditional = picked.filter((index, i) => index !== options[i]?.[0]);
  return picked.some((own, i) => conditional.some(index => index > own && sources[index]?.values.has(names[i] ?? "") === true));
}

// Every way to take one option of each list, the last list turning fastest.
function combinations({ search, options }: {
  search: Search;
  options: readonly (readonly number[])[];
}) {
  let all: number[][] = [[]];
  for (const each of options) {
    all = all.flatMap(start => each.map(option => [...start, option])).filter(picked => !isBeaten({
      search,
      picked,
      options
    }));
    const isTooMany = all.length > MOST_CHOICES;
    if (isTooMany) {
      throw new UnreadableValue(`its custom properties can have more than ${MOST_CHOICES} values together: set the property itself in the rules that change it`);
    }
  }

  return all;
}

// The rule with every chosen source applying, or null where they never do together.
function chosenRule({ search, picked, options }: {
  search: Search;
  picked: readonly number[];
  options: readonly (readonly number[])[];
}) {
  const { rule, sources } = search;
  const conditional = picked.filter((index, i) => index !== options[i]?.[0]);
  let result: Rule | null = rule;
  for (const index of new Set(conditional)) {
    const source = sources[index];
    result = result === null || source === undefined ? null : joined({
      rule: result,
      conditions: source.conditions
    });
  }

  return result;
}

/**
 * What the custom properties of an element the rule styles can be: first where
 * only the rule applies, then under each condition that changes one, so that a
 * later choice is right wherever an earlier one also applies.
 */
export function choicesOf(search: Search) {
  const { names, sources } = search;
  const options = optionsFor(search);
  const choices: Choice[] = [];
  const seen = new Set<string>();
  for (const picked of combinations({
    search,
    options
  })) {
    const rule = chosenRule({
      search,
      picked,
      options
    });
    const isPossible = rule !== null;
    if (!isPossible) {
      continue;
    }

    const values = new Map<string, string>();
    for (const [i, name] of names.entries()) {
      const value = sources[picked[i] ?? -1]?.values.get(name);
      const isDeclared = value !== undefined;
      if (isDeclared) {
        values.set(name, value);
      }
    }

    const key = `${conditionsKey(rule)}${JSON.stringify([...values])}`;
    const isNew = !seen.has(key);
    seen.add(key);
    choices.push(
      ...isNew ? [{
      rule,
      values
    }] : []
    );
  }

  return choices;
}
