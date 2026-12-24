import { parseVariable } from "#src/css/parse/math/values.js";
import { resolveVariable, ResourceKind, resourceNameOf } from "#src/css/runtime/sheets/resources.js";
import type { ResourceCatalogue } from "#src/css/runtime/sheets/resources.js";
import type { Variable } from "#src/css/translate/engine/variables.js";
import type { Translator } from "#src/css/translate/sheet/translator.js";
import { reportDeclarationProblem } from "#src/css/translate/sheet/translator.js";
import type { Declaration, Rule } from "#src/css/translate/types.js";
import { carriedName, UNKNOWN_VALUE } from "./carried-properties.ts";
import { resolveConditions } from "#src/css/translate/functions/calls/conditional-values.js";
import { mayOverlap } from "#src/css/translate/functions/overlaps.js";
import { choicesOf, propertySources, reachableNames } from "./property-sources.ts";
import type { Choice, PropertySource } from "./property-sources.ts";
import { referencesOf, replaceReferences, settled } from "./references.ts";
import { type DeclarationPlace, refusalsWith } from "./refused-declarations.ts";
import { conditionsKey, isImplied } from "./rule-conditions.ts";
import { styleTestHolds } from "./style-tests.ts";
import { NOTHING, UnreadableValue } from "#src/css/translate/functions/unreadable-value.js";

// A `var()` WinUI can look up stays one: the whole value, naming a resource of
// the right kind. Every other is written in: the rule has the value it means
// where only the rule applies, and a copy of it for each condition (a class, a
// state, a color scheme) under which the custom property has another one.

const BRUSH_SUFFIX = "Brush";
const VARIABLE_CALL = /(?<![\w-])var\(/iu;
const CONDITION_CALL = /(?<![\w-])if\(/iu;
const UNSET = "unset";
const FROM_AROUND = "a custom property it reads is set on an element around this one by a class or a state that changes as the app runs, or by a style: directive, and a Style is built before that: set it in a rule for this element (.open .title), or set the property itself";

interface Work {
  translator: Translator;
  catalogue: ResourceCatalogue;
  sources: readonly PropertySource[];
  declared: ReadonlySet<string>;
  /** The custom properties some rule declares: a Style cannot look them up on the element it styles. */
  scoped: ReadonlySet<string>;
  refusalsOf: ReturnType<typeof refusalsWith>;
}

/** A declaration with the value it has under the conditions of a rule. */
interface Result {
  rule: Rule;
  declaration: Declaration;
}

/** One declaration of a rule: its value where only the rule applies, and under the conditions that change it. */
interface Written {
  base: Declaration;
  conditional: readonly Result[];
}

function resourceKeyOf({ name, catalogue }: {
  name: string;
  catalogue: ResourceCatalogue;
}) {
  const base = resourceNameOf(name);
  return catalogue.keyOf(base) ?? catalogue.keyOf(`${base}${BRUSH_SUFFIX}`);
}

// Why a `var()` that is left cannot be written in.
function problemOf({ value, work: { translator, catalogue, declared } }: {
  value: string;
  work: Work;
}) {
  const [name = ""] = referencesOf(value);
  const key = resourceKeyOf({
    name,
    catalogue: translator.input.resources
  });
  const isResource = key !== undefined;
  if (isResource) {
    return `${name} is the WinUI resource ${key}, whose value only the running app knows: it can be a whole value, not a part of one`;
  }

  const isLoop = declared.has(name);
  if (isLoop) {
    return `${name} is defined by itself`;
  }

  const resolution = resolveVariable({
    catalogue,
    name,
    kind: ResourceKind.BRUSH
  });
  return resolution.isFound ? "" : resolution.reason;
}

// The value of a declaration for one choice of its custom properties.
function writtenValue({ value, values, work }: {
  value: string;
  values: ReadonlyMap<string, string>;
  work: Work;
}) {
  const { declared } = work;
  // One of WinUI's own that a class overrides is still WinUI's where the class is not
  function isKept(name: string) {
    return !values.has(name) && resourceKeyOf({
      name,
      catalogue: work.translator.input.resources
    }) !== undefined;
  }

  function valueOf(name: string) {
    const own = values.get(name);
    return own === undefined || own === NOTHING ? null : own;
  }

  function read(text: string) {
    return replaceReferences({
      value: text,
      valueOf,
      isKept,
      otherwise: name => (declared.has(name) ? NOTHING : null)
    });
  }
  const chosen = resolveConditions({
    value: read(value),
    decide: ({ text }) => styleTestHolds({
      text,
      valueOf(name) {
        const own = valueOf(name);
        return own === null ? null : read(own);
      }
    })
  }).value;
  if (chosen.includes(UNKNOWN_VALUE)) {
    throw new UnreadableValue(FROM_AROUND);
  }

  return chosen.includes(NOTHING) ? UNSET : settled(chosen);
}

function isTaken({ declaration, rule, work }: {
  declaration: Declaration;
  rule: Rule;
  work: Work;
}) {
  return !work.refusalsOf({
    elementType: rule.elementType,
    declarations: [declaration]
  }).has(declaration.at);
}

// The results without the ones that say again what an earlier one, which applies there too, already does.
function withoutRepeats(results: readonly Result[]) {
  const kept: Result[] = [];
  for (const result of results) {
    const lastOther = kept.findLastIndex(({ declaration }) => declaration.value !== result.declaration.value);
    const isRepeat = kept.slice(lastOther + 1).some(({ rule }) => isImplied({
      rule: result.rule,
      conditions: rule
    }));
    kept.push(...isRepeat ? [] : [result]);
  }

  return kept;
}

function writtenDeclaration({ declaration, rule, work }: {
  declaration: Declaration;
  rule: Rule;
  work: Work;
}) {
  const choices: Choice[] = choicesOf({
    rule,
    names: reachableNames({
      value: declaration.value,
      sources: work.sources
    }),
    sources: work.sources
  });
  const results = choices.map(choice => ({
    rule: choice.rule,
    declaration: {
      ...declaration,
      value: writtenValue({
        value: declaration.value,
        values: choice.values,
        work
      })
    } satisfies Declaration
  }));
  // One left whole is for the property to explain: it knows the kind it needs
  for (const result of results) {
    const isWhole = parseVariable(result.declaration.value) !== null;
    const isLeftOpen = !isWhole && VARIABLE_CALL.test(result.declaration.value) && !isTaken({
      declaration: result.declaration,
      rule,
      work
    });
    if (isLeftOpen) {
      throw new UnreadableValue(
        problemOf({
          value: result.declaration.value,
          work
        })
      );
    }
  }

  const [first, ...conditional] = withoutRepeats(results);
  return {
    base: first?.declaration ?? declaration,
    conditional
  } satisfies Written;
}

// The declarations whose `var()` or `if()` the build has to write in.
function openPlaces({ rule, work }: {
  rule: Rule;
  work: Work;
}) {
  const open = rule.declarations.filter(declaration => carriedName(declaration) === null && (VARIABLE_CALL.test(declaration.value) || CONDITION_CALL.test(declaration.value)));
  const isNoneOpen = open.length === 0;
  if (isNoneOpen) {
    return new Set<DeclarationPlace>();
  }

  const refused = work.refusalsOf({
    elementType: rule.elementType,
    declarations: rule.declarations.filter(declaration => carriedName(declaration) === null)
  });
  return new Set(open.filter(({ value, at }) => refused.has(at)
    || CONDITION_CALL.test(value)
    || [...referencesOf(value)].some(name => work.scoped.has(name))).map(({ at }) => at));
}

// The declarations of a rule written in; one that cannot be is reported and left out.
function writtenDeclarations({ rule, work }: {
  rule: Rule;
  work: Work;
}) {
  const places = openPlaces({
    rule,
    work
  });
  return rule.declarations.filter(declaration => carriedName(declaration) === null).flatMap(declaration => {
    const isOpen = places.has(declaration.at);
    if (!isOpen) {
      return [{
        base: declaration,
        conditional: []
      } satisfies Written];
    }

    try {
      return [writtenDeclaration({
        declaration,
        rule,
        work
      })];
    } catch (error) {
      if (!(error instanceof UnreadableValue)) {
        throw error;
      }

      reportDeclarationProblem({
        translator: work.translator,
        at: declaration.at,
        message: `${declaration.property}: ${error.message}`
      });
      return [];
    }
  });
}

// The copies of a rule for each condition, in an order where a later one wins where both apply.
function copiesOf(declarations: readonly Written[]) {
  const copies: Rule[] = [];
  for (const [i, { conditional, base }] of declarations.entries()) {
    const later = declarations.slice(i + 1).map(each => each.base).filter(({ property }) => mayOverlap({
      first: base.property,
      second: property
    }));
    for (const { rule, declaration } of conditional) {
      const last = copies.at(-1);
      const isSameCondition = last !== undefined && conditionsKey(last) === conditionsKey(rule);
      if (isSameCondition) {
        last.declarations.push(declaration, ...later);
      } else {
        copies.push({
          ...rule,
          declarations: [declaration, ...later],
          resourcesXaml: null
        });
      }
    }
  }

  return copies;
}

function writtenRule({ rule, work }: {
  rule: Rule;
  work: Work;
}) {
  const hasCarried = rule.declarations.some(declaration => carriedName(declaration) !== null);
  const declarations = writtenDeclarations({
    rule,
    work
  });
  const copies = copiesOf(declarations);
  rule.declarations = declarations.map(({ base }) => base);
  const isEmptied = hasCarried && declarations.length === 0 && rule.resourcesXaml === null;
  return isEmptied ? [] : [rule, ...copies];
}

// An animation is built once, so a keyframe takes the one value a custom property has everywhere.
function writeKeyframes(work: Work) {
  const { translator, sources } = work;
  for (const step of translator.keyframes.flatMap(({ steps }) => steps)) {
    for (const declaration of step.declarations) {
      const names = reachableNames({
        value: declaration.value,
        sources
      });
      const values = new Map(names.flatMap(name => {
        const all = sources.flatMap(source => source.values.get(name) ?? []);
        const [value] = all;
        const isConstant = value !== undefined && all.every(other => other === value);
        return isConstant ? [[name, value] as const] : [];
      }));
      const isWritten = names.length > 0 && names.every(name => values.has(name) || !work.declared.has(name));
      if (isWritten) {
        declaration.value = writtenValue({
          value: declaration.value,
          values,
          work
        });
      }
    }
  }
}

/**
 * Writes the custom properties into the declarations that WinUI cannot look
 * them up from, answers the style tests of every `if()`, and takes the carried
 * declarations out of the rules.
 */
export function resolveVariables({ translator, shared, catalogue }: {
  translator: Translator;
  /** The custom properties of `:root` in the stylesheets it is used with. */
  shared: readonly Variable[];
  catalogue: ResourceCatalogue;
}) {
  const sources = propertySources({
    variables: [...shared, ...translator.variables],
    rules: translator.rules
  });
  const work: Work = {
    translator,
    catalogue,
    sources,
    declared: new Set(sources.flatMap(({ values }) => [...values.keys()])),
    scoped: new Set(translator.rules.flatMap(({ declarations }) => declarations.flatMap(declaration => carriedName(declaration) ?? []))),
    refusalsOf: refusalsWith({
      catalogue,
      keyframes: translator.keyframes
    })
  };
  writeKeyframes(work);

  const written = translator.rules.toSorted((first, second) => first.order - second.order).map(rule => writtenRule({
    rule,
    work
  }));
  const rules = written.flat();
  const hasCopies = written.some(({ length }) => length > 1);
  translator.rules = rules;

  if (hasCopies) {
    for (const [i, rule] of rules.entries()) {
      rule.order = i;
    }
  }
}
