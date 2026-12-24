import { combineAll, combineAny, negated } from "./media-compose.ts";
import { NO_BOUNDS, sizeBounds } from "./media-bounds.ts";
import { type MediaCondition, ScrollFeature, ScrollSide, StuckEdge, type StyleTest } from "./media.ts";
import { styleValue } from "#src/css/conditions/scope/style-properties.js";
import { ConditionKind, foldCondition, parseCondition } from "#src/css/conditions/condition-tree.js";
import type { ConditionTerm } from "#src/css/conditions/condition-tree.js";
import { mediaProblem } from "#src/css/media/query-check.js";
import { splitCommas } from "#src/css/parse/syntax/split.js";

// `@container [name] <condition>` as the condition the runtime checks: sizes
// become bounds, `scroll-state()` a side of the container, `style()` a test of
// one custom property, and `and`, `or`, `not` what holds them together.

/** The conditions of an `@container`, or what is wrong with them. */
interface ContainerQuery {
  readonly condition: MediaCondition | null;
  readonly problem: string;
}

type ReadTerm = (input: {
  text: string;
  container: string;
  /** What the custom properties are where no element around the asking one sets them. */
  defaults: ReadonlyMap<string, string>;
}) => ContainerQuery;

const NAME = /^(?!(?:not|and|or|none)(?![\w-]))(?<name>-?[a-z_][\w-]*|--[\w-]+)(?=\s|$)(?<rest>[\s\S]*)$/iu;
const FUNCTION_START = /^(?:\(|not\s)/iu;
const FEATURE = /^(?<name>[a-z-]+)(?:\s*:\s*(?<value>[a-z-]+))?$/iu;
const STYLE_FEATURE = /^(?<name>--[\w-]+)(?:\s*:\s*(?<value>.+))?$/u;
const COMPARISON = /\s*(<=|>=|<|>|=)\s*/u;
const CUSTOM_PROPERTY = "--";
const PAIR_PARTS = 3;
const CHAIN_PARTS = 5;
const STUCK = "stuck";
// The features of a container's size that are no bounds: the media evaluator reads them, about that size.
const SHAPE_FEATURES = /^(?:(?:min|max)-)?(?:aspect-ratio|orientation)(?![\w-])|(?<![\w-])aspect-ratio$/iu;

const EXAMPLE = "write a condition such as (min-width: 400px), scroll-state(stuck: top) or style(--kind: card)";

// The logical sides as a left-to-right, top-to-bottom window lays them out.
const SIDES: ReadonlyMap<string, readonly ScrollSide[]> = new Map<string, readonly ScrollSide[]>([
  ["top", [ScrollSide.TOP]],
  ["bottom", [ScrollSide.BOTTOM]],
  ["left", [ScrollSide.LEFT]],
  ["right", [ScrollSide.RIGHT]],
  ["none", [ScrollSide.NONE]],
  ["block-start", [ScrollSide.TOP]],
  ["block-end", [ScrollSide.BOTTOM]],
  ["inline-start", [ScrollSide.LEFT]],
  ["inline-end", [ScrollSide.RIGHT]],
  ["y", [ScrollSide.TOP, ScrollSide.BOTTOM]],
  ["x", [ScrollSide.LEFT, ScrollSide.RIGHT]],
  ["block", [ScrollSide.TOP, ScrollSide.BOTTOM]],
  ["inline", [ScrollSide.LEFT, ScrollSide.RIGHT]]
]);

const SNAP_AXES: ReadonlyMap<string, readonly ScrollSide[]> = new Map<string, readonly ScrollSide[]>([
  ["none", [ScrollSide.NONE]],
  ["x", [ScrollSide.X]],
  ["y", [ScrollSide.Y]],
  ["inline", [ScrollSide.X]],
  ["block", [ScrollSide.Y]],
  ["both", [ScrollSide.X, ScrollSide.Y]]
]);

const FLIPPED: ReadonlyMap<string, StyleTest["operator"]> = new Map<string, StyleTest["operator"]>([
  ["<", ">"],
  ["<=", ">="],
  [">", "<"],
  [">=", "<="],
  ["=", "="]
]);

function read(condition: MediaCondition) {
  return {
    condition,
    problem: ""
  } satisfies ContainerQuery;
}

function refuse(problem: string) {
  return {
    condition: null,
    problem
  } satisfies ContainerQuery;
}

function isStuckEdge(side: ScrollSide): side is StuckEdge {
  return Object.values<ScrollSide>(StuckEdge).includes(side);
}

function isScrollFeature(name: string): name is ScrollFeature {
  return Object.values<string>(ScrollFeature).includes(name);
}

// One side of one scroll feature, about the container `name` finds.
function scrollLeaf({ feature, side, container }: {
  feature: string;
  side: ScrollSide;
  container: string;
}) {
  const isStuck = feature === STUCK && isStuckEdge(side);
  return {
    ...NO_BOUNDS,
    container,
    ...isStuck ? { stuck: side } : {},
    ...isScrollFeature(feature) ? {
      scroll: {
        feature,
        side
      }
    } : {}
  } satisfies MediaCondition;
}

// `stuck: top`, or `stuck` alone: at any edge.
function readScrollFeature({ text, container }: Parameters<ReadTerm>[0]) {
  const { name = "", value } = FEATURE.exec(text.toLowerCase())?.groups ?? {};
  const isKnown = name === STUCK || isScrollFeature(name);
  if (!isKnown) {
    return refuse(`scroll-state(${text}) is not a scroll state: write stuck, scrollable, scrolled or snapped`);
  }

  const isBoolean = value === undefined;
  if (isBoolean) {
    return read(
      negated(
        scrollLeaf({
          feature: name,
          side: ScrollSide.NONE,
          container
        })
      )
    );
  }

  const isSnapped = name === ScrollFeature.SNAPPED;
  const sides = (isSnapped ? SNAP_AXES : SIDES).get(value);
  const isUnknownSide = sides === undefined;
  if (isUnknownSide) {
    return refuse(`scroll-state(${text}): write ${[...(isSnapped ? SNAP_AXES : SIDES).keys()].join(", ")}`);
  }

  const leaves = sides.map(side => scrollLeaf({
    feature: name,
    side,
    container
  }));
  return read(isSnapped ? combineAll(leaves) : combineAny(leaves));
}

function styleLeaf({ container, defaults, test }: {
  container: string;
  defaults: ReadonlyMap<string, string>;
  test: Omit<StyleTest, "fallback">;
}) {
  const fallback = defaults.get(test.name);
  return {
    ...NO_BOUNDS,
    container,
    style: {
      ...test,
      value: styleValue(test.value),
      ...fallback === undefined ? {} : { fallback }
    }
  } satisfies MediaCondition;
}

// An operator as written after the name, or turned round when the name is on its right.
function operatorOf({ text, isNameFirst }: {
  text: string;
  isNameFirst: boolean;
}) {
  const flipped = FLIPPED.get(text) ?? "=";
  return isNameFirst ? FLIPPED.get(flipped) ?? "=" : flipped;
}

// `--size > 10px`, `10px <= --size < 20px`: one test for each operator.
function styleRange({ parts, container, defaults }: {
  parts: readonly string[];
  container: string;
  defaults: ReadonlyMap<string, string>;
}) {
  const [first = "", operator = "", second = "", secondOperator = "", third = ""] = parts;
  const isNameFirst = first.startsWith(CUSTOM_PROPERTY);
  const name = isNameFirst ? first : second;
  const isNamed = name.startsWith(CUSTOM_PROPERTY);
  if (!isNamed) {
    return refuse(`style(${parts.join(" ")}): compare a custom property, such as style(--columns > 2)`);
  }

  const near = styleLeaf({
    container,
    defaults,
    test: {
      name,
      operator: operatorOf({
        text: operator,
        isNameFirst
      }),
      value: isNameFirst ? second : first
    }
  });
  const isChain = parts.length === CHAIN_PARTS;
  return read(
           isChain ? combineAll([near, styleLeaf({
    container,
    defaults,
    test: {
      name,
      operator: operatorOf({
        text: secondOperator,
        isNameFirst: true
      }),
      value: third
    }
  })]) : near
         );
}

function readStyleFeature({ text, container, defaults }: Parameters<ReadTerm>[0]) {
  const plain = STYLE_FEATURE.exec(text)?.groups;
  const isPlain = plain !== undefined;
  if (isPlain) {
    const { name = "", value = "" } = plain;
    return read(
      styleLeaf({
        container,
        defaults,
        test: {
          name,
          operator: value === "" ? "set" : "=",
          value
        }
      })
    );
  }

  const parts = text.split(COMPARISON).map(part => part.trim());
  const isRange = parts.length === PAIR_PARTS || parts.length === CHAIN_PARTS;
  return isRange ? styleRange({
    parts,
    container,
    defaults
  }) : refuse(`style(${text}) asks about a property WinUI has no container for: a style query reads a custom property, such as style(--kind: card)`);
}

// `(width > 400px)`, `(orientation: portrait)`: about the size of the container.
function readSizeFeature({ text, container }: Parameters<ReadTerm>[0]) {
  const bounds = sizeBounds(text);
  const isBounds = bounds !== null;
  if (isBounds) {
    return read({
      ...bounds,
      container
    });
  }

  const isShape = SHAPE_FEATURES.test(text);
  const query = `(${text.toLowerCase()})`;
  const isReadable = isShape && mediaProblem(query) === null;
  return isReadable ? read({
    ...NO_BOUNDS,
    container,
    query
  }) : refuse(`@container (${text}) is not a size this library can measure: write width, height, inline-size, block-size (in px), aspect-ratio or orientation`);
}

const READERS: ReadonlyMap<string, ReadTerm> = new Map([
  ["", readSizeFeature],
  ["scroll-state", readScrollFeature],
  ["style", readStyleFeature]
]);

const REFUSED_FUNCTIONS: ReadonlyMap<string, string> = new Map([
  ["anchored", "WinUI places a Popup or a Flyout itself, and does not say which side it fell back to"]
]);

type ReadCondition = (input: Parameters<ReadTerm>[0] & {
  read: ReadTerm;
}) => ContainerQuery;

// A function's own condition, `scroll-state((stuck: top) and (scrollable: bottom))`, or its one feature.
function readFunction({ term, container, defaults, readNested }: {
  term: ConditionTerm;
  container: string;
  defaults: ReadonlyMap<string, string>;
  readNested: ReadCondition;
}) {
  const reader = READERS.get(term.name);
  const isUnknown = reader === undefined;
  if (isUnknown) {
    const reason = REFUSED_FUNCTIONS.get(term.name) ?? EXAMPLE;
    return refuse(`@container ${term.name}() has no WinUI meaning (${reason})`);
  }

  const isNested = term.name !== "" && FUNCTION_START.test(term.text);
  return isNested ? readNested({
    text: term.text,
    container,
    defaults,
    read: reader
  }) : reader({
    text: term.text,
    container,
    defaults
  });
}

function combine({ kind, conditions }: {
  kind: Exclude<ConditionKind, typeof ConditionKind.TERM>;
  conditions: readonly MediaCondition[];
}) {
  const [first] = conditions;
  const isNegation = kind === ConditionKind.NOT && first !== undefined;
  if (isNegation) {
    return negated(first);
  }

  return kind === ConditionKind.AND ? combineAll(conditions) : combineAny(conditions);
}

function readTree({ text, container, defaults, read: readTerm }: Parameters<ReadCondition>[0]) {
  const node = parseCondition(text);
  const isUnreadable = node === null;
  if (isUnreadable) {
    return refuse(`@container ${text} is not a condition: ${EXAMPLE}`);
  }

  return foldCondition<ContainerQuery>({
    node,
    fold({ node: current, children }) {
      const isTerm = current.kind === ConditionKind.TERM;
      if (isTerm) {
        const isPlain = current.name === "";
        return isPlain ? readTerm({
          text: current.text,
          container,
          defaults
        }) : readFunction({
          term: current,
          container,
          defaults,
          readNested: readTree
        });
      }

      const failed = children.find(({ condition }) => condition === null);
      return failed ?? read(
        combine({
          kind: current.kind,
          conditions: children.flatMap(({ condition }) => condition ?? [])
        })
      );
    }
  });
}

function readOne({ text, defaults }: {
  text: string;
  defaults: ReadonlyMap<string, string>;
}) {
  const { name = "", rest = text } = NAME.exec(text)?.groups ?? {};
  const condition = rest.trim();
  const isNameAlone = condition === "";
  if (isNameAlone) {
    return name === "" ? refuse(`@container needs a name or a condition: ${EXAMPLE}`) : read({
      ...NO_BOUNDS,
      container: name
    });
  }

  return readTree({
    text: condition,
    container: name,
    defaults,
    read: readSizeFeature
  });
}

/**
 * Reads the prelude of an `@container` rule: a name, a condition or both, and a
 * comma between several of which one must hold. Null when it asks about
 * something no container of a window answers, with the reason. `defaults` are
 * the custom properties of `:root`, which a `style()` falls back on.
 */
export function parseContainerQuery({ prelude, defaults = new Map() }: {
  prelude: string;
  defaults?: ReadonlyMap<string, string>;
}) {
  const queries = splitCommas(prelude).map(text => readOne({
    text,
    defaults
  }));
  const failed = queries.find(({ condition }) => condition === null);
  return failed ?? read(combineAny(queries.flatMap(({ condition }) => condition ?? [])));
}
