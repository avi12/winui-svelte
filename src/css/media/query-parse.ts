import { FeatureKind } from "./feature-types.ts";
import { MEDIA_FEATURES } from "./features.ts";
import { splitCommas } from "#src/css/parse/syntax/split.js";

/** The nodes of a parsed media query. */
export const MediaNodeKind = {
  TYPE: "type",
  BOOLEAN: "boolean",
  TEST: "test",
  NOT: "not",
  AND: "and",
  EITHER: "or"
} as const;

/** The nodes of a parsed media query. */
export type MediaNodeKind = (typeof MediaNodeKind)[keyof typeof MediaNodeKind];


type NodeParser = (input: {
  text: string;
  unknown: string[];
}) => MediaNode | null;

/** A comparison operator of a range media query. */
export type Comparison = "=" | "<" | "<=" | ">" | ">=";

/** One node of a parsed query. */
export type MediaNode =
  | {
    readonly kind: typeof MediaNodeKind.TYPE;
    readonly name: string;
  }
  | {
    readonly kind: typeof MediaNodeKind.BOOLEAN;
    readonly feature: string;
  }
  | {
    readonly kind: typeof MediaNodeKind.TEST;
    readonly feature: string;
    readonly operator: Comparison;
    readonly value: string;
  }
  | {
    readonly kind: typeof MediaNodeKind.NOT;
    readonly node: MediaNode;
  }
  | {
    readonly kind: typeof MediaNodeKind.AND | typeof MediaNodeKind.EITHER;
    readonly nodes: readonly MediaNode[];
  };

/** A parsed media query list, the names it uses that the table does not know, and the queries that are none. */
export interface ParsedMedia {
  readonly queries: readonly MediaNode[];
  readonly unknown: readonly string[];
  readonly unreadable: readonly string[];
}

const CHAIN_PARTS = 5;

const COMPARISON_PARTS = 3;

export const TRUE_TYPES = new Set(["all", "screen"]);

const FALSE_TYPES = new Set(["print", "speech", "tty", "tv", "projection", "handheld", "braille", "embossed", "aural"]);

const PREFIXED = /^(?<webkit>-webkit-)?(?:(?<limit>min|max)-)?(?<base>.+)$/u;

const OPERATOR = /\s*(<=|>=|<|>|=)\s*/u;

const FEATURE_NAME = /^[a-z-]+$/u;

const OPERATORS = new Map<string, Comparison>([
  ["=", "="],
  ["<", "<"],
  ["<=", "<="],
  [">", ">"],
  [">=", ">="]
]);

const FLIPPED = new Map<string, Comparison>([
  ["<", ">"],
  ["<=", ">="],
  [">", "<"],
  [">=", "<="],
  ["=", "="]
]);

const LIMIT_OPERATORS = new Map<string | undefined, Comparison>([
  ["min", ">="],
  ["max", "<="]
]);

function comparisonOf(text: string) {
  return OPERATORS.get(text) ?? "=";
}

function flip(operator: string) {
  return FLIPPED.get(operator) ?? "=";
}

// Splits `(a) and (b)` / `not (a)` into its parenthesised groups and words.
function conditionTokens(text: string) {
  const tokens: string[] = [];
  let depth = 0;
  let current = "";
  for (const character of text) {
    const isOpening = character === "(";
    const isClosing = character === ")";
    const isSeparator = /\s/u.test(character) && depth === 0;
    depth += Number(isOpening) - Number(isClosing);

    if (isSeparator) {
      const isPending = current !== "";
      if (isPending) {
        tokens.push(current);
      }

      current = "";
      continue;
    }

    current += character;
  }

  const isPending = current !== "";
  if (isPending) {
    tokens.push(current);
  }

  return tokens;
}

function nameOf({ base, limit, isWebkit }: {
  base: string;
  limit: string | undefined;
  isWebkit: boolean;
}) {
  return {
    feature: `${isWebkit ? "-webkit-" : ""}${base}`,
    operator: LIMIT_OPERATORS.get(limit) ?? "="
  };
}

function featureTest({ name, operator, value, unknown }: {
  name: string;
  operator: Comparison;
  value: string;
  unknown: string[];
}) {
  const parts = PREFIXED.exec(name)?.groups ?? {};
  const resolved = nameOf({
    base: parts["base"] ?? name,
    limit: parts["limit"],
    isWebkit: parts["webkit"] !== undefined
  });
  const direct = MEDIA_FEATURES.get(name);
  const isDirect = direct !== undefined;
  if (isDirect) {
    return {
      kind: MediaNodeKind.TEST,
      feature: name,
      operator,
      value
    } satisfies MediaNode;
  }

  const prefixed = MEDIA_FEATURES.get(resolved.feature);
  const isRange = prefixed?.kind === FeatureKind.RANGE && parts["limit"] !== undefined;
  if (!isRange) {
    unknown.push(name);
  }

  return {
    kind: MediaNodeKind.TEST,
    feature: resolved.feature,
    operator: resolved.operator,
    value
  } satisfies MediaNode;
}

function isFeatureName(text: string) {
  return FEATURE_NAME.test(text) || MEDIA_FEATURES.has(text);
}

// `width >= 600px`, `600px <= width`, `400px <= width <= 700px`.
function rangeNode({ parts, unknown }: {
  parts: readonly string[];
  unknown: string[];
}) {
  const isChain = parts.length === CHAIN_PARTS;
  const [first = "", firstOperator = "", second = "", secondOperator = "", third = ""] = parts;
  if (isChain) {
    const low = featureTest({
      name: second,
      operator: flip(firstOperator),
      value: first,
      unknown
    });
    const high = featureTest({
      name: second,
      operator: comparisonOf(secondOperator),
      value: third,
      unknown
    });
    return {
      kind: MediaNodeKind.AND,
      nodes: [low, high]
    } satisfies MediaNode;
  }

  const isNameFirst = MEDIA_FEATURES.has(first) || (isFeatureName(first) && !MEDIA_FEATURES.has(second));
  return isNameFirst ? featureTest({
    name: first,
    operator: comparisonOf(firstOperator),
    value: second,
    unknown
  }) : featureTest({
    name: second,
    operator: flip(firstOperator),
    value: first,
    unknown
  });
}

function featureNode({ text, unknown }: {
  text: string;
  unknown: string[];
}) {
  const colon = /^(?<name>[\w-]+)\s*:\s*(?<value>.+)$/u.exec(text)?.groups;
  const isColonForm = colon !== undefined;
  if (isColonForm) {
    return featureTest({
      name: colon["name"] ?? "",
      operator: "=",
      value: colon["value"] ?? "",
      unknown
    });
  }

  const parts = text.split(OPERATOR);
  const isRange = parts.length === COMPARISON_PARTS || parts.length === CHAIN_PARTS;
  if (isRange) {
    return rangeNode({
      parts,
      unknown
    });
  }

  const isName = FEATURE_NAME.test(text) || text.startsWith("-webkit-");
  if (!isName) {
    return null;
  }

  const isKnown = MEDIA_FEATURES.has(text);
  if (!isKnown) {
    unknown.push(text);
  }

  return {
    kind: MediaNodeKind.BOOLEAN,
    feature: text
  } satisfies MediaNode;
}

// The condition parser comes in as a parameter: a parser that names the one that calls it
// has a type TypeScript cannot infer, and a return type is not written here.
function groupNode({ group, unknown, parseCondition }: {
  group: string;
  unknown: string[];
  parseCondition: NodeParser;
}) {
  const isGroup = group.startsWith("(") && group.endsWith(")");
  if (!isGroup) {
    return null;
  }

  const inner = group.slice(1, -1).trim();
  const isNested = inner.startsWith("(") || /^not\s/u.test(inner);
  return isNested ? parseCondition({
    text: inner,
    unknown
  }) : featureNode({
    text: inner,
    unknown
  });
}

// The groups of `(a) and (b)` and the one operator between them; null where it is not that form.
function combinedNodes({ tokens, unknown }: {
  tokens: readonly string[];
  unknown: string[];
}) {
  const nodes: MediaNode[] = [];
  let operator: "and" | "or" = "and";
  for (const [index, token] of tokens.entries()) {
    const isOperatorSlot = index % 2 === 1;
    if (isOperatorSlot) {
      const isFirstOperator = index === 1;
      const isCombinator = token === "and" || token === "or";
      const isMixed = !isFirstOperator && operator !== token;
      const isInvalid = !isCombinator || isMixed;
      if (isInvalid) {
        return null;
      }

      operator = token;
      continue;
    }

    const node = groupNode({
      group: token,
      unknown,
      parseCondition: conditionNode
    });
    const isUnreadable = node === null;
    if (isUnreadable) {
      return null;
    }

    nodes.push(node);
  }

  return {
    nodes,
    operator
  };
}

function conditionNode({ text, unknown }: {
  text: string;
  unknown: string[];
}) {
  const tokens = conditionTokens(text);
  const [head, ...rest] = tokens;
  const isNegation = head === "not";
  if (isNegation) {
    const negated = groupNode({
      group: rest.join(" "),
      unknown,
      parseCondition: conditionNode
    });
    const isUnreadable = negated === null;
    return isUnreadable ? null : {
      kind: MediaNodeKind.NOT,
      node: negated
    } satisfies MediaNode;
  }

  const combined = combinedNodes({
    tokens,
    unknown
  });
  const isUnreadable = combined === null;
  if (isUnreadable) {
    return null;
  }

  const { nodes, operator } = combined;
  const [only] = nodes;
  const isSingle = nodes.length === 1 && only !== undefined;
  if (isSingle) {
    return only;
  }

  const isEmpty = nodes.length === 0;
  return isEmpty ? null : {
    kind: operator,
    nodes
  } satisfies MediaNode;
}

function queryNode({ text, unknown }: {
  text: string;
  unknown: string[];
}) {
  const lowered = text.trim().toLowerCase();
  const isCondition = lowered.startsWith("(") || /^not\s*\(/u.test(lowered);
  if (isCondition) {
    return conditionNode({
      text: lowered,
      unknown
    });
  }

  const typed = /^(?<modifier>not|only)?\s*(?<type>[a-z]+)(?:\s+and\s+(?<condition>.+))?$/u.exec(lowered)?.groups;
  const name = typed?.["type"] ?? "";
  const isKnownType = TRUE_TYPES.has(name) || FALSE_TYPES.has(name);
  const isTypeMissing = typed === undefined || !isKnownType;
  if (isTypeMissing) {
    return null;
  }

  const type = {
    kind: MediaNodeKind.TYPE,
    name
  } satisfies MediaNode;
  const condition = typed["condition"];
  const hasCondition = condition !== undefined;
  const inner = hasCondition ? conditionNode({
    text: condition,
    unknown
  }) : type;
  const isUnreadable = inner === null;
  if (isUnreadable) {
    return null;
  }

  const both = hasCondition ? {
    kind: MediaNodeKind.AND,
    nodes: [type, inner]
  } satisfies MediaNode : type;
  const isNegated = typed["modifier"] === "not";
  return isNegated ? {
    kind: MediaNodeKind.NOT,
    node: both
  } satisfies MediaNode : both;
}

const NEVER: MediaNode = {
  kind: MediaNodeKind.NOT,
  node: {
    kind: MediaNodeKind.TYPE,
    name: "all"
  }
};

/**
 * Parses a media query list (`screen and (min-width: 600px), print`). A query
 * that does not parse never matches, as in CSS; `unknown` names the features
 * the table cannot answer, and `unreadable` holds what does not parse, which a
 * build reports.
 */
export function parseMediaList(text: string) {
  const unknown: string[] = [];
  const unreadable: string[] = [];
  const queries = splitCommas(text).map(query => {
    const node = queryNode({
      text: query,
      unknown
    });
    const isUnreadable = node === null;
    if (isUnreadable) {
      unreadable.push(query);
    }

    return node ?? NEVER;
  });
  return {
    queries,
    unknown,
    unreadable
  } satisfies ParsedMedia;
}
