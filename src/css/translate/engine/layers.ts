import type { Rule } from "#src/css/translate/types.js";

const LAYER_SEPARATOR = ".";
// Between its rule (and the dark and reduced motion copies of it) and the next one.
const EIGHTH_STEP = 0.125;

/**
 * The cascade layers of a sheet (`@layer base, components;` and `@layer base {}`):
 * a layer's place is where its name first appears, a later layer beats an
 * earlier one, a layer's own rules beat the ones of the layers inside it, and a
 * rule outside every layer beats them all. Nested layers are named `outer.inner`.
 */
export interface LayerOrder {
  names: string[];
  /** The layer being read, or null outside any. */
  current: string | null;
  anonymous: number;
}

interface LayerNames {
  readonly names: readonly string[];
}

/** A sheet's layers before it names any: the ones the stylesheets used with it name come first. */
export function createLayerOrder(names: readonly string[] = []) {
  return {
    names: [...names],
    current: null,
    anonymous: 0
  } satisfies LayerOrder;
}

// `a.b.c` and the layers it is in: `a`, `a.b`, `a.b.c`.
function pathsOf(name: string) {
  const parts = name.split(LAYER_SEPARATOR);
  return parts.map((_, i) => parts.slice(0, i + 1).join(LAYER_SEPARATOR));
}

/** Puts a layer in order if it is not yet (a `@layer a, b.c;` statement), under the current one, after the layers it is in. */
export function declareLayer({ order, name }: {
  order: LayerOrder;
  name: string;
}) {
  const full = order.current === null ? name : `${order.current}${LAYER_SEPARATOR}${name}`;
  for (const path of pathsOf(full)) {
    const isKnown = order.names.includes(path);
    if (!isKnown) {
      order.names.push(path);
    }
  }

  return full;
}

/** Reads `body` inside the layer `name` (an empty name is an anonymous layer). */
export function withinLayer({ order, name, body }: {
  order: LayerOrder;
  name: string;
  body(): void;
}) {
  const outer = order.current;
  order.current = declareLayer({
    order,
    name: name === "" ? `#${order.anonymous++}` : name
  });
  try {
    body();
  } finally {
    order.current = outer;
  }
}

// Where two layers part: the ones there compare by who was named first, and a layer comes after what it holds.
function compareLayers({ order, first, second }: {
  order: LayerNames;
  first: string;
  second: string;
}) {
  const firstPaths = pathsOf(first);
  const secondPaths = pathsOf(second);
  const depth = firstPaths.findIndex((path, i) => path !== secondPaths[i]);
  const isSecondInFirst = depth === -1;
  const firstPath = firstPaths[depth];
  const secondPath = secondPaths[depth];
  const isParted = firstPath !== undefined && secondPath !== undefined;
  if (isParted) {
    return order.names.indexOf(firstPath) - order.names.indexOf(secondPath);
  }

  return isSecondInFirst ? secondPaths.length - firstPaths.length : -1;
}

/** The layers from the weakest to the strongest. */
export function rankedLayers(order: LayerNames) {
  return order.names.toSorted((first, second) => compareLayers({
    order,
    first,
    second
  }));
}

/**
 * `!important` turns the layers around: the first layer's beats the last
 * one's, and both beat one outside every layer. Such declarations move to a rule
 * of their own whose place says so; a sheet with none in a layer is left alone.
 */
export function splitImportantLayers({ rules, count }: {
  rules: Rule[];
  /** How many layers the sheet has. */
  count: number;
}) {
  const isNeeded = rules.some(({ layer, declarations }) => layer !== undefined && declarations.some(({ isImportant }) => isImportant));
  if (!isNeeded) {
    return;
  }

  const added: Rule[] = [];
  for (const rule of rules) {
    const important = rule.declarations.filter(({ isImportant }) => isImportant);
    const isSplit = important.length > 0;
    if (!isSplit) {
      continue;
    }

    rule.declarations = rule.declarations.filter(({ isImportant }) => !isImportant);
    added.push({
      ...rule,
      order: rule.order + EIGHTH_STEP,
      declarations: important,
      layer: rule.layer === undefined ? 0 : count - rule.layer,
      resourcesXaml: null
    });
  }

  rules.push(...added);
}
