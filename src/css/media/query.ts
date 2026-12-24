import { FeatureKind } from "./feature-types.ts";
import { MEDIA_FEATURES, MediaUnit } from "./features.ts";
import { type Comparison, type MediaNode, MediaNodeKind, type ParsedMedia } from "./query-parse.ts";
import type { FeatureAnswer, MediaChange, MediaFeature, MediaInputs } from "./features.ts";
import { TRUE_TYPES } from "./query-parse.ts";
import { splitCommas } from "#src/css/parse/syntax/split.js";

export { type ParsedMedia, parseMediaList } from "./query-parse.ts";

const CSS_DPI = 96;

const CM_PER_INCH = 2.54;

/** What a resolution is written in, and the device pixels per px each is worth. */
export const RESOLUTION_UNITS: ReadonlyMap<string, number> = new Map([
  ["dppx", 1],
  ["x", 1],
  ["dpi", 1 / CSS_DPI],
  ["dpcm", CM_PER_INCH / CSS_DPI]
]);

const LENGTH_UNITS: ReadonlyMap<string, number> = new Map([
  ["px", 1],
  ["", 1]
]);

/** A value in the unit of its feature; null where it is not one. */
export function amountOf({ text, unit }: {
  text: string;
  unit: MediaUnit | undefined;
}) {
  const trimmed = text.trim();
  const isRatio = unit === MediaUnit.ratio;
  if (isRatio) {
    const [numerator = "", denominator = "1"] = trimmed.split("/");
    const ratio = Number(numerator) / Number(denominator);
    return Number.isFinite(ratio) ? ratio : null;
  }

  const match = /^(?<number>-?\d*\.?\d+)(?<suffix>[a-z]*)$/u.exec(trimmed)?.groups;
  const amount = Number(match?.["number"]);
  const suffix = match?.["suffix"] ?? "";
  const multipliers = unit === MediaUnit.resolution ? RESOLUTION_UNITS : LENGTH_UNITS;
  const multiplier = unit === MediaUnit.number ? 1 : multipliers.get(suffix);
  const isReadable = match !== undefined && multiplier !== undefined && Number.isFinite(amount);
  return isReadable ? amount * multiplier : null;
}

function compare({ actual, operator, target }: {
  actual: number;
  operator: Comparison;
  target: number;
}) {
  const results = new Map<Comparison, boolean>([
    ["=", actual === target],
    ["<", actual < target],
    ["<=", actual <= target],
    [">", actual > target],
    [">=", actual >= target]
  ]);
  return results.get(operator) ?? false;
}

function holdsKeyword({ feature, answer, value }: {
  feature: MediaFeature;
  answer: FeatureAnswer;
  value: string;
}) {
  const answers = keywordsOf(answer);
  const { order } = feature;
  const isUnordered = order === undefined;
  if (isUnordered) {
    return answers.includes(value);
  }

  const wanted = order.indexOf(value);
  const reached = Math.max(...answers.map(each => order.indexOf(each)));
  return wanted >= 0 && reached >= wanted;
}

function keywordsOf(answer: FeatureAnswer) {
  const isKeyword = typeof answer === "string";
  if (isKeyword) {
    return [answer];
  }

  const isList = typeof answer === "object" && answer !== null;
  return isList ? answer : [];
}

// Whether a number-valued feature is true on its own: anything but zero.
function isBooleanHeld({ feature, answer }: {
  feature: MediaFeature;
  answer: FeatureAnswer;
}) {
  const isUnknown = answer === null;
  if (isUnknown) {
    return false;
  }

  const isNumber = typeof answer === "number";
  if (isNumber) {
    return answer !== 0;
  }

  return keywordsOf(answer).some(each => each !== feature.falseKeyword && each !== "none");
}

function evaluateTest({ node, inputs }: {
  node: Extract<MediaNode, { kind: typeof MediaNodeKind.TEST | typeof MediaNodeKind.BOOLEAN }>;
  inputs: MediaInputs;
}) {
  const feature = MEDIA_FEATURES.get(node.feature);
  const isFeatureUnknown = feature === undefined;
  if (isFeatureUnknown) {
    return null;
  }

  const answer = feature.read(inputs);
  const isBoolean = node.kind === MediaNodeKind.BOOLEAN;
  if (isBoolean) {
    return isBooleanHeld({
      feature,
      answer
    });
  }

  const value = node.value.trim().toLowerCase();
  const isRange = feature.kind === FeatureKind.RANGE;
  if (!isRange) {
    const isComparison = node.operator !== "=";
    return isComparison ? null : holdsKeyword({
      feature,
      answer,
      value
    });
  }

  const target = amountOf({
    text: value,
    unit: feature.unit
  });
  const isTargetUnreadable = target === null;
  if (isTargetUnreadable) {
    return null;
  }

  const isNumber = typeof answer === "number";
  return isNumber ? compare({
    actual: answer,
    operator: node.operator,
    target
  }) : false;
}

function childrenOf(node: MediaNode) {
  const isNegation = node.kind === MediaNodeKind.NOT;
  if (isNegation) {
    return [node.node];
  }

  const isGroup = node.kind === MediaNodeKind.AND || node.kind === MediaNodeKind.EITHER;
  return isGroup ? node.nodes : [];
}

// A node whose children are known: true, false, or null (unknown), which a query list treats as false.
function combine({ node, children, inputs }: {
  node: MediaNode;
  children: readonly (boolean | null)[];
  inputs: MediaInputs;
}) {
  switch (node.kind) {
    case MediaNodeKind.TYPE:
      return TRUE_TYPES.has(node.name);
    case MediaNodeKind.NOT: {
      const [isHeld = null] = children;
      const isUnknown = isHeld === null;
      return isUnknown ? null : !isHeld;
    }
    case MediaNodeKind.AND:
    case MediaNodeKind.EITHER: {
      const isAnd = node.kind === MediaNodeKind.AND;
      const isDecisiveFound = children.includes(!isAnd);
      if (isDecisiveFound) {
        return !isAnd;
      }

      return children.includes(null) ? null : isAnd;
    }
    default:
      return evaluateTest({
        node,
        inputs
      });
  }
}

// Three-valued as in the spec. The tree is walked children first with a stack, not by recursion.
function evaluateNode({ node, inputs }: {
  node: MediaNode;
  inputs: MediaInputs;
}) {
  const walked: MediaNode[] = [];
  const pending = [node];
  for (let current = pending.pop(); current !== undefined; current = pending.pop()) {
    walked.push(current);
    pending.push(...childrenOf(current));
  }

  const results = new Map<MediaNode, boolean | null>();
  for (const current of walked.reverse()) {
    results.set(
      current, combine({
        node: current,
        children: childrenOf(current).map(child => results.get(child) ?? null),
        inputs
      })
    );
  }

  return results.get(node) ?? null;
}

/** Whether any query of the list holds against the inputs. */
export function mediaListMatches({ parsed, inputs }: {
  parsed: ParsedMedia;
  inputs: MediaInputs;
}) {
  return parsed.queries.some(node => evaluateNode({
    node,
    inputs
  }) === true);
}

function collectFeatures({ node, names }: {
  node: MediaNode;
  names: Set<string>;
}) {
  const isGroup = node.kind === MediaNodeKind.AND || node.kind === MediaNodeKind.EITHER;
  if (isGroup) {
    for (const each of node.nodes) {
      collectFeatures({
        node: each,
        names
      });
    }

    return;
  }

  const isNegation = node.kind === MediaNodeKind.NOT;
  if (isNegation) {
    collectFeatures({
      node: node.node,
      names
    });
    return;
  }

  const isFeature = node.kind === MediaNodeKind.BOOLEAN || node.kind === MediaNodeKind.TEST;
  if (isFeature) {
    names.add(node.feature);
  }
}

/** The changes that can flip the list's answer: what a watcher has to listen to. */
export function changesOf(parsed: ParsedMedia) {
  const names = new Set<string>();
  for (const node of parsed.queries) {
    collectFeatures({
      node,
      names
    });
  }

  const changes = new Set<MediaChange>();
  for (const name of names) {
    for (const change of MEDIA_FEATURES.get(name)?.changes ?? []) {
      changes.add(change);
    }
  }

  return changes;
}

/** The media text of a list, normalised (the key a cache and `MediaQueryList.media` use). */
export function normalizedMedia(text: string) {
  return splitCommas(text).map(query => query.trim().replaceAll(/\s+/gu, " ").toLowerCase()).join(", ");
}
