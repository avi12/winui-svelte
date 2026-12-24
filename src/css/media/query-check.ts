import { FeatureKind } from "./feature-types.ts";
import { MEDIA_FEATURES } from "./features.ts";
import { type MediaNode, MediaNodeKind } from "./query-parse.ts";
import { amountOf, parseMediaList } from "./query.ts";

// What a build says of a media query that would never hold: a browser takes a
// name or a value it does not know as false and goes on, and an author then
// looks for the reason in the wrong place. Nothing at run time reads this.

const ON_OFF = ["none", "hover"];
const POINTERS = ["none", "coarse", "fine"];
const REDUCIBLE = ["no-preference", "reduce"];
const DYNAMIC_RANGES = ["standard", "high"];

// The keywords CSS has for each feature that takes one.
const KEYWORDS: ReadonlyMap<string, readonly string[]> = new Map([
  ["orientation", ["portrait", "landscape"]],
  ["display-mode", ["fullscreen", "standalone", "minimal-ui", "browser", "picture-in-picture", "window-controls-overlay"]],
  ["display-state", ["fullscreen", "maximized", "minimized", "normal"]],
  ["resizable", ["true", "false"]],
  ["color-gamut", ["srgb", "p3", "rec2020"]],
  ["dynamic-range", DYNAMIC_RANGES],
  ["video-dynamic-range", DYNAMIC_RANGES],
  ["hover", ON_OFF],
  ["any-hover", ON_OFF],
  ["pointer", POINTERS],
  ["any-pointer", POINTERS],
  ["scan", ["interlace", "progressive"]],
  ["update", ["none", "slow", "fast"]],
  ["overflow-block", ["none", "scroll", "paged"]],
  ["overflow-inline", ["none", "scroll"]],
  ["scripting", ["none", "initial-only", "enabled"]],
  ["prefers-color-scheme", ["light", "dark"]],
  ["prefers-contrast", ["no-preference", "more", "less", "custom"]],
  ["prefers-reduced-motion", REDUCIBLE],
  ["prefers-reduced-transparency", REDUCIBLE],
  ["prefers-reduced-data", REDUCIBLE],
  ["forced-colors", ["none", "active"]],
  ["inverted-colors", ["none", "inverted"]],
  ["light-level", ["dim", "normal", "washed"]],
  ["nav-controls", ["none", "back"]],
  ["device-posture", ["continuous", "folded"]]
]);

// The features and values of a query, whatever joins them.
function testsOf(queries: readonly MediaNode[]) {
  const pending = [...queries];
  const tests: Extract<MediaNode, { kind: typeof MediaNodeKind.TEST }>[] = [];
  for (const node of pending) {
    const isNegation = node.kind === MediaNodeKind.NOT;
    const isGroup = node.kind === MediaNodeKind.AND || node.kind === MediaNodeKind.EITHER;
    const isTest = node.kind === MediaNodeKind.TEST;
    if (isNegation) {
      pending.push(node.node);
    } else if (isGroup) {
      pending.push(...node.nodes);
    } else if (isTest) {
      tests.push(node);
    }
  }

  return tests;
}

function valueProblem({ feature: name, value }: Extract<MediaNode, { kind: typeof MediaNodeKind.TEST }>) {
  const feature = MEDIA_FEATURES.get(name);
  const isRange = feature?.kind === FeatureKind.RANGE;
  if (isRange) {
    const isReadable = amountOf({
      text: value,
      unit: feature.unit
    }) !== null;
    return isReadable ? null : `(${name}) is compared with a ${feature.unit ?? "number"}, and "${value}" is none${feature.unit === "length" ? ": write px" : ""}`;
  }

  const keywords = KEYWORDS.get(name);
  const isUnknown = keywords !== undefined && !keywords.includes(value);
  return isUnknown ? `(${name}: ${value}) never holds: the values are ${keywords.join(", ")}` : null;
}

/** Why a media query list would never hold in part or whole, or null for one the evaluator reads through. */
export function mediaProblem(text: string) {
  const { queries, unknown, unreadable } = parseMediaList(text);
  const [name] = unknown;
  const isNameUnknown = name !== undefined;
  if (isNameUnknown) {
    return `(${name}) is not a media feature this library can answer (see the table of media features in src/css/API.md)`;
  }

  const [query] = unreadable;
  const isUnreadable = query !== undefined;
  if (isUnreadable) {
    return `"${query}" is not a media query: write a type or a condition in parentheses, such as screen and (width >= 600px)`;
  }

  return testsOf(queries).map(valueProblem).find(problem => problem !== null) ?? null;
}
