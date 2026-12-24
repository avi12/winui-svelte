import { replaceLightDark } from "#src/css/parse/color/light-dark.js";
import { replaceEnvironmentVariables } from "#src/css/parse/conditions/environment-variables.js";
import type { Block, RuleBlock } from "#src/css/parse/syntax/parser.js";
import { BlockKind } from "#src/css/parse/syntax/parser.js";
import { resourceNameOf } from "#src/css/runtime/sheets/resources.js";
import type { ResourceCatalogue } from "#src/css/runtime/sheets/resources.js";
import type { Variable } from "#src/css/translate/engine/variables.js";
import { variableEntries } from "#src/css/translate/engine/variables.js";
import type { Declaration } from "#src/css/translate/types.js";
import { ColorScheme } from "#src/css/translate/types.js";
import { isCircular, referencesOf, settled } from "./references.ts";
import { NOTHING } from "#src/css/translate/functions/unreadable-value.js";

// A custom property is a WinUI resource, which holds a color or a number and is
// read by whole values only. For every other use (`--ease: ease-out`, a
// `calc()` of one, one that a class or a `:hover` sets: a Style looks a resource
// up in the app alone) the build writes the value in, and for that it needs to
// know which rule declares what: a rule that declares a
// property the sheet reads carries it as a declaration of this name, until
// `resolveVariables` has written every value in.

const CARRIED_PREFIX = "carried ";
const CUSTOM_PROPERTY = "--";
/** What the build writes before the name of a custom property that an element inherits, with the value it is given. */
export const INHERITED_PREFIX = "--winui-inherited";
/** The value of a custom property only the running app knows. */
export const UNKNOWN_VALUE = "-winui-unknown()";
const NESTING_SELECTOR = "&";
const ROOT = /:root(?![\w-])/iu;
const PART = /::/u;
const STATE = /(?<!:):(?!where\(|is\(|not\()[a-z-]+/iu;
const LIGHT_DARK = "--light-dark";
// `--a: initial` is a property with no value; the other keywords leave the inherited one, which `:root` gives
const NO_VALUE = "initial";
const INHERITING: ReadonlySet<string> = new Set(["inherit", "unset", "revert", "revert-layer", "revert-rule"]);

/** The custom property a declaration carries to its rule, or null for any other declaration. */
export function carriedName(declaration: Declaration) {
  const { property } = declaration;
  return property.startsWith(CARRIED_PREFIX) ? property.slice(CARRIED_PREFIX.length) : null;
}

/** A declaration's value carried by its rule as a custom property that only the build reads. */
export function onlyCarried({ declaration, name }: {
  declaration: Declaration;
  name: string;
}) {
  return {
    ...declaration,
    property: `${CARRIED_PREFIX}${name}`
  } satisfies Declaration;
}

interface Surroundings {
  /** The selectors around a rule, and its own. */
  selector: string;
  catalogue: ResourceCatalogue;
  referenced: ReadonlySet<string>;
  /** The ones style queries read as the app runs, from the rule itself. */
  queried: ReadonlySet<string>;
  /** The custom properties of `:root`. */
  root: readonly Variable[];
}

// The value as the rest of the translation reads it, a `light-dark()` as its light half.
function workedOut(value: string) {
  const { value: replaced, pairs } = replaceLightDark({
    value: settled(replaceEnvironmentVariables(value)),
    nameFor: () => LIGHT_DARK
  });
  return {
    value: replaced,
    halves: pairs.map(({ name, light }) => ({
      name,
      value: light,
      scheme: ColorScheme.DEFAULT
    } satisfies Variable))
  };
}

// Whether WinUI has a resource that holds this value (or defines one of this name, whose kind is then reported).
function isResource({ declaration, declared, catalogue }: {
  declaration: Declaration;
  declared: readonly Variable[];
  catalogue: ResourceCatalogue;
}) {
  const { value, halves } = workedOut(declaration.value);
  const isKnown = catalogue.keyOf(resourceNameOf(declaration.property)) !== undefined;
  return isKnown || variableEntries({
    variable: {
      name: declaration.property,
      value,
      scheme: ColorScheme.DEFAULT
    },
    catalogue,
    declared: [...declared, ...halves],
    reportProblem() {}
  }).length > 0;
}

function variablesOf(declarations: readonly Declaration[]) {
  return declarations.filter(({ property }) => property.startsWith(CUSTOM_PROPERTY)).map(({ property, value }) => ({
    name: property,
    value: workedOut(value).value,
    scheme: ColorScheme.DEFAULT
  } satisfies Variable));
}

// A referenced custom property is carried, and stays a resource too where it can be one.
function carriedDeclarations({ rule, surroundings }: {
  rule: RuleBlock;
  surroundings: Surroundings;
}) {
  const { selector, catalogue, referenced, queried, root } = surroundings;
  const isPlain = !ROOT.test(selector) && !PART.test(selector);
  if (!isPlain) {
    return rule.declarations;
  }

  const declared = [...root, ...variablesOf(rule.declarations)];
  const hasState = STATE.test(selector);
  const values = new Map(declared.map(({ name, value }) => [name, value]));
  return rule.declarations.flatMap(declaration => {
    const isInherited = declaration.property.startsWith(INHERITED_PREFIX);
    if (isInherited) {
      return [{
        ...declaration,
        property: `${CARRIED_PREFIX}${declaration.property.slice(INHERITED_PREFIX.length)}`
      } satisfies Declaration];
    }

    const isRead = referenced.has(declaration.property) && !isCircular({
      name: declaration.property,
      values
    });
    if (!isRead) {
      return [declaration];
    }

    const keyword = declaration.value.trim().toLowerCase();
    const isGivenUp = INHERITING.has(keyword);
    if (isGivenUp) {
      return [];
    }

    const isKept = queried.has(declaration.property) || (!hasState && isResource({
      declaration,
      declared,
      catalogue
    }));
    const carried = {
      ...declaration,
      property: `${CARRIED_PREFIX}${declaration.property}`,
      value: keyword === NO_VALUE ? NOTHING : declaration.value
    } satisfies Declaration;
    return isKept ? [declaration, carried] : [carried];
  });
}

function selectorInside({ outer, selector }: {
  outer: string;
  selector: string;
}) {
  const isSame = selector === NESTING_SELECTOR || outer === "";
  return isSame ? outer || selector : `${outer} ${selector}`;
}

function carriedRule({ rule, surroundings }: {
  rule: RuleBlock;
  surroundings: Surroundings;
}) {
  const inside = {
    ...surroundings,
    selector: selectorInside({
      outer: surroundings.selector,
      selector: rule.selector
    })
  } satisfies Surroundings;
  const nested: RuleBlock[] = rule.nested.map(child => carriedRule({
    rule: child,
    surroundings: inside
  }));
  return {
    ...rule,
    declarations: carriedDeclarations({
      rule,
      surroundings: inside
    }),
    nested,
    nestedAtRules: rule.nestedAtRules.map(block => ({
      ...block,
      children: carriedBlocks({
        blocks: block.children ?? [],
        surroundings: inside
      })
    }))
  } satisfies RuleBlock;
}

function carriedBlocks({ blocks, surroundings }: {
  blocks: readonly Block[];
  surroundings: Surroundings;
}) {
  const carried: Block[] = blocks.map(block => {
    const isRule = block.kind === BlockKind.RULE;
    if (isRule) {
      return carriedRule({
        rule: block,
        surroundings
      });
    }

    return block.children === null ? block : {
      ...block,
      children: carriedBlocks({
        blocks: block.children,
        surroundings
      })
    };
  });
  return carried;
}

function rulesIn(blocks: readonly Block[]) {
  const rules: RuleBlock[] = blocks.flatMap(block => {
    const isRule = block.kind === BlockKind.RULE;
    return isRule ? [block, ...rulesIn(block.nested), ...rulesIn(block.nestedAtRules)] : rulesIn(block.children ?? []);
  });
  return rules;
}

/**
 * The blocks with each custom property the sheet reads carried by the rules
 * that declare it, and the names read. One that no WinUI resource can hold, or
 * that a rule with a state sets, is only carried.
 */
export function carryCustomProperties({ blocks, catalogue, queried }: {
  blocks: readonly Block[];
  catalogue: ResourceCatalogue;
  /** The names `@container style()` reads. */
  queried: ReadonlySet<string>;
}) {
  const rules = rulesIn(blocks);
  const referenced = new Set(rules.flatMap(rule => rule.declarations.flatMap(({ value }) => [...referencesOf(value)])));
  const root = rules.filter(rule => ROOT.test(rule.selector)).flatMap(rule => variablesOf(rule.declarations));
  return {
    referenced,
    blocks: carriedBlocks({
      blocks,
      surroundings: {
        selector: "",
        catalogue,
        referenced,
        queried,
        root
      }
    })
  };
}
