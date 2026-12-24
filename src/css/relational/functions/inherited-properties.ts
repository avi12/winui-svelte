import { parseComplexSelector, splitSelectorList } from "#src/css/parse/selectors/complex-selector.js";
import { specificityOf, weightOf } from "#src/css/parse/selectors/parts/specificity.js";
import type { Block } from "#src/css/parse/syntax/parser.js";
import { BlockKind } from "#src/css/parse/syntax/parser.js";
import { type Context, generatedName, give } from "#src/css/relational/selectors/context.js";
import type { FlatRule } from "#src/css/relational/selectors/flatten.js";
import { MatchKind } from "#src/css/relational/selectors/matching/formula.js";
import { matches } from "#src/css/relational/selectors/matching/matches.js";
import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import { UnresolvableSelector } from "#src/css/relational/selectors/unresolvable.js";
import { INHERITED_PREFIX, UNKNOWN_VALUE } from "#src/css/translate/functions/variables/carried-properties.js";
import { referencesOf, replaceReferences } from "#src/css/translate/functions/variables/references.js";
import { NOTHING } from "#src/css/translate/functions/unreadable-value.js";
import { flatRulesIn } from "./style-rules.ts";

// A custom property is inherited, and a WinUI Style reads none from the
// elements around it. The markup says what is around an element, so an element
// that reads a property a rule gives to one of those is given the value itself,
// in a rule weaker than every other: its own value still wins.

const CUSTOM_PROPERTY = "--";
const ROOT = /:root(?![\w-])/iu;
const PART = "::";
const INLINE_PROPERTY = /\bstyle:(?<name>--[\w-]+)/gu;

/** A value a property has, and the at-rules it has it under. */
interface Entry {
  readonly value: string;
  readonly wrappers: readonly string[];
}

/** The custom properties of an element: the values each can have, a later one winning where it applies. */
type Values = ReadonlyMap<string, readonly Entry[]>;

/** A selector of a rule that declares custom properties, with the elements it matches. */
interface Declaring {
  readonly rule: FlatRule;
  readonly weight: number;
  readonly matched: ReadonlyMap<TemplateElement, boolean>;
}

const NOTHING_INHERITED: Values = new Map();
const NO_ENTRY: Entry = {
  value: NOTHING,
  wrappers: []
};
const MOST_ENTRIES = 16;

// The elements a selector matches: true where the markup decides, false where the running window does.
function matchedBy({ context, selector }: {
  context: Context;
  selector: string;
}) {
  const parsed = parseComplexSelector(selector);
  const matched = new Map<TemplateElement, boolean>();
  const isSkipped = !parsed.isValid || selector.includes(PART);
  if (isSkipped) {
    return {
      matched,
      weight: 0
    };
  }

  try {
    for (const [element, match] of matches({
      compounds: parsed.compounds,
      elements: context.elements
    })) {
      matched.set(element, match.kind === MatchKind.YES);
    }
  } catch (error) {
    // A selector that cannot be resolved is reported where it is written
    if (!(error instanceof UnresolvableSelector)) {
      throw error;
    }
  }

  return {
    matched,
    weight: weightOf(specificityOf(parsed.compounds))
  };
}

function hasCustomProperty(rule: FlatRule) {
  return rule.declarations.some(({ property }) => property.startsWith(CUSTOM_PROPERTY));
}

// The selectors that declare custom properties, the weakest first.
function declaringRules({ context, rules }: {
  context: Context;
  rules: readonly FlatRule[];
}) {
  return rules
    .filter(rule => hasCustomProperty(rule) && !ROOT.test(rule.selector))
    .flatMap(rule => splitSelectorList(rule.selector).map(selector => ({
      rule,
      ...matchedBy({
        context,
        selector
      })
    } satisfies Declaring)))
    .toSorted((first, second) => first.weight - second.weight);
}

// A value for each one that the properties it reads can have, on the element that declares it.
function workedOut({ name, entry, values }: {
  name: string;
  entry: Entry;
  values: Values;
}) {
  let entries: readonly Entry[] = [entry];
  for (const read of referencesOf(entry.value)) {
    const known = read === name ? [] : values.get(read) ?? [];
    const isSometimes = known[0] !== undefined && known[0].wrappers.length > 0;
    const others = isSometimes ? [NO_ENTRY, ...known] : known;
    const isLeft = others.length === 0 || entries.length * others.length > MOST_ENTRIES;
    if (isLeft) {
      continue;
    }

    entries = entries.flatMap(each => others.map(other => ({
      value: replaceReferences({
        value: each.value,
        valueOf: asked => asked === read ? other.value : null,
        isKept: () => true
      }),
      wrappers: [...each.wrappers, ...other.wrappers]
    } satisfies Entry)));
  }

  return entries;
}

// What a rule adds to the values of an element it matches: in its place, or beside the others where only sometimes.
function withEntry({ values, name, entry, isSure }: {
  values: Map<string, readonly Entry[]>;
  name: string;
  entry: Entry;
  isSure: boolean;
}) {
  const isAlways = isSure && entry.wrappers.length === 0;
  const added = isSure ? entry : {
    ...entry,
    value: UNKNOWN_VALUE
  };
  values.set(name, isAlways ? [added] : [...values.get(name) ?? [], added]);
}

// The custom properties a `style:` directive writes in the opening tag: the script gives them.
function inlineNames({ context, element }: {
  context: Context;
  element: TemplateElement;
}) {
  const [child] = element.childLevel.items.filter(item => item !== null);
  const tag = context.source.slice(element.start, child?.start ?? element.end);
  return [...tag.matchAll(INLINE_PROPERTY)].map(match => match.groups?.["name"] ?? "");
}

function valuesReader({ context, declaring }: {
  context: Context;
  declaring: readonly Declaring[];
}) {
  const known = new Map<TemplateElement, Values>();
  function valuesOf(element: TemplateElement | null) {
    if (element === null) {
      return NOTHING_INHERITED;
    }

    const read = known.get(element);
    const isRead = read !== undefined;
    if (isRead) {
      return read;
    }

    const inherited: Values = valuesOf(element.parent);
    const values = new Map(inherited);
    const own = new Set<string>();
    for (const { rule, matched } of declaring) {
      const isSure = matched.get(element);
      const isUnmatched = isSure === undefined;
      if (isUnmatched) {
        continue;
      }

      for (const { property, value } of rule.declarations.filter(({ property: name }) => name.startsWith(CUSTOM_PROPERTY))) {
        withEntry({
          values,
          name: property,
          entry: {
            value,
            wrappers: rule.wrappers
          },
          isSure
        });
        own.add(property);
      }
    }

    for (const name of inlineNames({
      context,
      element
    })) {
      values.set(name, [{
        value: UNKNOWN_VALUE,
        wrappers: []
      }]);
    }

    // What a value reads is what the element that declares it has, not the one that inherits it
    const settled: Values = new Map([...values].map(([name, entries]) => [name, own.has(name) ? entries.flatMap(entry => workedOut({
      name,
      entry,
      values
    })) : entries]));
    known.set(element, settled);
    return settled;
  }
  return valuesOf;
}

// The properties an `@property` says are each element's own.
function uninherited(blocks: readonly Block[]) {
  const names = blocks.flatMap(block => {
    const isProperty = block.kind === BlockKind.AT_RULE && block.name === "property";
    const declarations = isProperty ? (block.children ?? []).flatMap(child => (child.kind === BlockKind.RULE ? child.declarations : [])) : [];
    const isOwn = isProperty && declarations.some(({ property, value }) => property === "inherits" && value.trim().toLowerCase() === "false");
    return isOwn ? [block.prelude.trim()] : [];
  });
  return new Set(names);
}

// The rules that give an element of the generated class what it inherits.
function inheritedText({ name, inherited }: {
  name: string;
  inherited: readonly (readonly [string, readonly Entry[]])[];
}) {
  return inherited.flatMap(([property, entries]) => entries.map(({ value, wrappers }) => {
    let text = `:where(.${name}) { ${INHERITED_PREFIX}${property}: ${value}; }`;
    for (const wrapper of wrappers.toReversed()) {
      text = `${wrapper} { ${text} }`;
    }

    return text;
  })).join(" ");
}

/**
 * Gives each element that reads a custom property of an element around it that
 * value, in the rules written before the author's.
 */
export function giveInheritedProperties({ context, blocks }: {
  context: Context;
  blocks: readonly Block[];
}) {
  const rules = flatRulesIn(blocks);
  const declaring = declaringRules({
    context,
    rules
  });
  const own = uninherited(blocks);
  const declared = new Set(declaring.flatMap(({ rule }) => rule.declarations.map(({ property }) => property).filter(property => property.startsWith(CUSTOM_PROPERTY) && !own.has(property))));
  const reads = new Map<TemplateElement, Set<string>>();
  for (const rule of declared.size === 0 ? [] : rules) {
    const names = rule.declarations.flatMap(({ value }) => [...referencesOf(value)]).filter(name => declared.has(name));
    const selectors = names.length === 0 ? [] : splitSelectorList(rule.selector);
    for (const element of selectors.flatMap(selector => [...matchedBy({
      context,
      selector
    }).matched.keys()])) {
      reads.set(element, new Set([...reads.get(element) ?? [], ...names]));
    }
  }

  const valuesOf = valuesReader({
    context,
    declaring
  });
  const written = new Set<string>();
  for (const [element, names] of reads) {
    const around = valuesOf(element.parent);
    const inherited = [...names].flatMap(name => {
      const entries = around.get(name);
      return entries === undefined ? [] : [[name, entries] as const];
    });
    const isNone = inherited.length === 0;
    if (isNone) {
      continue;
    }

    const name = generatedName({
      context,
      key: `inherited|${JSON.stringify(inherited)}`
    });
    give({
      context,
      element,
      name
    });

    const isNew = !written.has(name);
    written.add(name);
    context.prelude.push(
      ...isNew ? [inheritedText({
      name,
      inherited
    })] : []
    );
  }
}
