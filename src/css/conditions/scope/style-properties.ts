import type { Block, RuleBlock } from "#src/css/parse/syntax/parser.js";
import { BlockKind } from "#src/css/parse/syntax/parser.js";
import { parseColor } from "#src/css/parse/color/colors.js";
import { foldMath } from "#src/css/parse/math/expression/fold.js";
import { parseLength, parseNumber } from "#src/css/parse/math/values.js";
import type { Declaration } from "#src/css/translate/types.js";

// The custom properties an `@container style(...)` reads. A custom property is
// a XAML resource where its value is a color or a length; a word (`card`) is no
// resource, so it is kept for the queries that ask, and only for those.

/** The custom properties style queries read, and what they are where no element sets them. */
export interface StyleProperties {
  readonly names: Set<string>;
  readonly defaults: Map<string, string>;
}

const STYLE_FUNCTION = /(?<![\w-])style\(/iu;
const CUSTOM_PROPERTY = /--[\w-]+/gu;
const CUSTOM_PREFIX = "--";
const ROOT = /^(?::global\(\s*)?:root\)?$/u;
const NUMBER = /^(?<number>[+-]?\d*\.?\d+)(?<unit>[a-z%]*)$/iu;
const RESOURCE_SYNTAX = /<(?:color|length|number|integer|percentage|length-percentage|image|angle|time)>/iu;
const CALL = /^[a-z-]+\(/iu;
const QUOTES = /^["']|["']$/gu;

// Whether a custom property of this value is a XAML resource: a color, a length, a number, or a call that gives one.
function isResourceValue(value: string) {
  const text = value.trim();
  return parseColor(text) !== null || parseLength(text) !== null || parseNumber(text) !== null || CALL.test(text);
}

/** Reads the custom property names a container query asks a `style()` about. */
function styleNamesIn(prelude: string) {
  const isAsking = STYLE_FUNCTION.test(prelude);
  return isAsking ? prelude.match(CUSTOM_PROPERTY) ?? [] : [];
}

/** A value as the queries compare it: math folded, a number in its shortest form, one space between words. */
export function styleValue(value: string) {
  const folded = foldMath(value.trim()).replaceAll(/\s+/gu, " ");
  const { number, unit = "" } = NUMBER.exec(folded)?.groups ?? {};
  return number === undefined ? folded : `${Number(number)}${unit.toLowerCase()}`;
}

/** The descriptors of an `@property` that is registered for queries (its syntax is a word, not a color or a length), or null. */
export function keywordProperty(block: Block) {
  const isProperty = block.kind === BlockKind.AT_RULE && block.name === "property";
  if (!isProperty) {
    return null;
  }

  const declarations = (block.children ?? []).flatMap(child => (child.kind === BlockKind.RULE ? child.declarations : []));
  const values = new Map(declarations.map(({ property, value }) => [property, value]));
  const initial = values.get("initial-value") ?? "";
  const syntax = (values.get("syntax") ?? "").replaceAll(QUOTES, "").trim();
  const isAnything = syntax === "*" || syntax === "";
  const isResource = isAnything ? initial === "" || isResourceValue(initial) : RESOURCE_SYNTAX.test(syntax);
  return isResource ? null : {
    name: block.prelude.trim(),
    initial
  };
}

function rootDeclarations(block: Block) {
  const isRoot = block.kind === BlockKind.RULE && ROOT.test(block.selector.trim());
  return isRoot ? block.declarations.filter(({ property }) => property.startsWith(CUSTOM_PREFIX)) : [];
}

/** Adds what one block of a stylesheet says of the properties: a query that asks, a registration, `:root`'s own values. */
export function collectStyleProperties({ properties, block, isConditional }: {
  properties: StyleProperties;
  block: Block;
  /** Whether it stands in an at-rule that may not hold. */
  isConditional: boolean;
}) {
  const isContainer = block.kind === BlockKind.AT_RULE && block.name === "container";
  for (const name of isContainer ? styleNamesIn(block.prelude) : []) {
    properties.names.add(name);
  }

  const registered = keywordProperty(block);
  const isRegistered = registered !== null;
  if (isRegistered) {
    const { name, initial } = registered;
    properties.names.add(name);

    const isInitial = initial !== "" && !properties.defaults.has(name);
    if (isInitial) {
      properties.defaults.set(name, styleValue(initial));
    }
  }

  for (const { property, value } of isConditional ? [] : rootDeclarations(block)) {
    properties.defaults.set(property, styleValue(value));
  }
}

/**
 * Splits a rule's declarations: `values` are the custom properties the queries
 * read on what the rule styles, and `declarations` the rest. One with a color or
 * a length is in both, as it is a resource too.
 */
export function splitStyleProperties({ block, names }: {
  block: RuleBlock;
  names: ReadonlySet<string>;
}) {
  const asked = block.declarations.filter(({ property }) => names.has(property));
  const words: ReadonlySet<Declaration> = new Set(asked.filter(({ value }) => !isResourceValue(value)));
  return {
    values: new Map(asked.map(({ property, value }) => [property, styleValue(value)])),
    declarations: block.declarations.filter(declaration => !words.has(declaration)),
    /** The declarations that stand for another value, which a query cannot read. */
    unread: asked.filter(({ value }) => value.includes("var("))
  };
}
