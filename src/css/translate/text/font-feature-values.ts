import type { AtRuleBlock, Block } from "#src/css/parse/syntax/parser.js";
import { BlockKind } from "#src/css/parse/syntax/parser.js";
import { splitCommas, splitWords } from "#src/css/parse/syntax/split.js";
import type { Rule, SourcePosition } from "#src/css/translate/types.js";

// `@font-feature-values Gabriola { @styleset { fancy: 6 } }`: names for the
// numbered alternates of a font, which `font-variant-alternates: styleset(fancy)`
// then asks for. The build writes the tags they stand for, so a window reads no names.

// The functions of `font-variant-alternates`, and how many numbers a name of each stands for at most.
const FEATURE_KINDS: ReadonlyMap<string, number> = new Map([
  ["styleset", Number.POSITIVE_INFINITY],
  ["character-variant", 2],
  ["stylistic", 1],
  ["swash", 1],
  ["ornaments", 1],
  ["annotation", 1]
]);

const HISTORICAL_FORMS = "historical-forms";
const QUOTES = /^["']|["']$/gu;
const WHOLE_NUMBER = /^\d+$/u;
const CALL = /(?<![\w-])(?<kind>styleset|character-variant|stylistic|swash|ornaments|annotation)\((?<names>[^()]*)\)/giu;
const ALTERNATES = new Set(["font-variant-alternates", "font-variant"]);
const FAMILY = "font-family";
const KEY_SEPARATOR = "\n";

/** The numbers each name stands for, by family, function and name (`featureValueKey`). */
export type FontFeatureValues = ReadonlyMap<string, readonly number[]>;

function familyOf(name: string) {
  return name.trim().replaceAll(QUOTES, "").toLowerCase();
}

function featureValueKey({ family, kind, name }: {
  family: string;
  kind: string;
  name: string;
}) {
  return [familyOf(family), kind.toLowerCase(), name].join(KEY_SEPARATOR);
}

function readFeatureBlock({ block, families }: {
  block: Block;
  families: readonly string[];
}) {
  const isFeature = block.kind === BlockKind.AT_RULE && (FEATURE_KINDS.has(block.name) || block.name === HISTORICAL_FORMS);
  if (!isFeature) {
    const written = block.kind === BlockKind.AT_RULE ? `@${block.name}` : block.selector;
    return {
      entries: [],
      problems: [{
        message: `@font-feature-values holds ${[...FEATURE_KINDS.keys()].map(kind => `@${kind}`).join(", ")}, not ${written}`,
        at: block.at
      }]
    };
  }

  const declarations = (block.children ?? []).flatMap(child => (child.kind === BlockKind.RULE ? child.declarations : []));
  const most = FEATURE_KINDS.get(block.name) ?? 1;
  const read = declarations.map(({ property, value, at }) => {
    const numbers = splitWords(value);
    const isReadable = numbers.length > 0 && numbers.length <= most && numbers.every(number => WHOLE_NUMBER.test(number));
    return {
      name: property,
      numbers: numbers.map(Number),
      problems: isReadable ? [] : [{
        message: `@font-feature-values @${block.name} ${property}: write ${most === 1 ? "a whole number" : "whole numbers"}, as the font numbers its alternates`,
        at
      }]
    };
  });
  return {
    entries: families.flatMap(family => read.map(({ name, numbers }) => [featureValueKey({
      family,
      kind: block.name,
      name
    }), numbers] as const)),
    problems: read.flatMap(({ problems }) => problems)
  };
}

/** Reads one `@font-feature-values`: the numbers its names stand for, and what is wrong with it. */
export function readFontFeatureValues(block: AtRuleBlock) {
  const families = splitCommas(block.prelude).filter(family => family !== "");
  const { children } = block;
  const isIncomplete = families.length === 0 || children === null;
  if (isIncomplete) {
    return {
      entries: [],
      problems: [{
        message: "@font-feature-values needs a font family and a block, such as @font-feature-values Gabriola { @styleset { fancy: 6 } }",
        at: block.at
      }]
    };
  }

  const read = children.map(child => readFeatureBlock({
    block: child,
    families
  }));
  return {
    entries: read.flatMap(({ entries }) => entries),
    problems: read.flatMap(({ problems }) => problems)
  };
}

// The numbers of a name: in the families the rule is drawn with, or else in the one family that has it.
function numbersOf({ values, families, kind, name }: {
  values: FontFeatureValues;
  families: readonly string[];
  kind: string;
  name: string;
}) {
  const own = families.map(family => values.get(
                                       featureValueKey({
    family,
    kind,
    name
  })
                                     )).find(numbers => numbers !== undefined);
  const ending = featureValueKey({
    family: "",
    kind,
    name
  });
  const others = [...values].filter(([key]) => key.endsWith(ending)).map(([, numbers]) => numbers);
  const isAgreed = new Set(others.map(numbers => numbers.join())).size === 1;
  return own ?? (families.length === 0 && isAgreed ? others[0] : undefined);
}

// The OpenType tags a function of `font-variant-alternates` turns on, for each number of a name; none for one WinUI has no property for.
function wordsFor({ kind, number }: {
  kind: string;
  number: number;
}) {
  const words = new Map([
    ["styleset", [`ss${String(number).padStart(2, "0")}=1`]],
    ["stylistic", [`salt=${number}`]],
    ["swash", [`swsh=${number}`, `cswh=${number}`]],
    ["annotation", [`nalt=${number}`]]
  ]);
  return words.get(kind) ?? [];
}

const NO_PROPERTY: ReadonlyMap<string, string> = new Map([
  ["character-variant", "WinUI's Typography has no property for a character variant (cv01 to cv99): use a style set of the font, styleset()"],
  ["ornaments", "WinUI's Typography has no property for ornaments (ornm): write the ornament's own character"]
]);

// The words one call stands for, or why it stands for none.
function alternatesOf({ kind, names, family, values }: {
  kind: string;
  names: string;
  family: string;
  values: FontFeatureValues;
}) {
  const refusal = NO_PROPERTY.get(kind);
  const isRefused = refusal !== undefined;
  if (isRefused) {
    return {
      words: [],
      problem: refusal
    };
  }

  const families = family === "" ? [] : splitCommas(family);
  const numbers = splitCommas(names).map(name => numbersOf({
    values,
    families,
    kind,
    name
  }));
  const known = numbers.filter(each => each !== undefined);
  const isKnown = known.length === numbers.length;
  return isKnown ? {
    words: known.flat().flatMap(number => wordsFor({
      kind,
      number
    })),
    problem: null
  } : {
    words: [],
    problem: `no @font-feature-values gives ${family === "" ? "one family (write font-family in the same rule)" : family} this name: declare it, as @font-feature-values Gabriola { @styleset { fancy: 6 } } does`
  };
}

/**
 * Writes the OpenType tags in place of the names of `@font-feature-values`
 * (`styleset(fancy)` becomes `ss06=1`), which the typography group sets.
 *
 * @param options - The rules of a sheet, changed in place, the names it knows, and where a problem goes.
 */
export function resolveFontFeatures({ rules, values, report }: {
  rules: readonly Rule[];
  values: FontFeatureValues;
  report: (input: {
    message: string;
    at: SourcePosition;
  }) => void;
}) {
  for (const { declarations } of rules) {
    const family = declarations.findLast(({ property }) => property === FAMILY)?.value ?? "";
    for (const declaration of declarations.filter(({ property }) => ALTERNATES.has(property))) {
      const { property, at } = declaration;
      const replaced = declaration.value.replaceAll(CALL, (call, kind: string, names: string) => {
        const { words, problem } = alternatesOf({
          kind: kind.toLowerCase(),
          names,
          family,
          values
        });
        const isProblem = problem !== null;
        if (isProblem) {
          report({
            message: `${property}: ${call} has no WinUI meaning (${problem})`,
            at
          });
        }

        return words.join(" ");
      }).trim();
      declaration.value = replaced === "" ? "normal" : replaced;
    }
  }
}
