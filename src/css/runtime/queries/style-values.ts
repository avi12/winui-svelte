// The custom properties `@container style(...)` reads: each styled element
// says which its rules give it, and a query looks for the nearest element
// around it that has one, as a custom property inherits.

import type { ContainerNative } from "./containers.ts";
import { isContainerNamed } from "./containers.ts";
import type { StyleTest } from "#src/css/parse/conditions/media.js";
import { identityOf } from "#src/winrt/native-identity.js";

const valuesByElement = new Map<unknown, ReadonlyMap<string, string>>();
const watchers = new Set<{
  readonly names: ReadonlySet<string>;
  readonly handler: () => void;
}>();
const NOTHING: ReadonlyMap<string, string> = new Map();
const UNIT = /[a-z%]*$/iu;

/** Says which custom properties `control` has now; the queries that ask about one that changed are told. */
export function publishStyles({ control, values }: {
  control: object;
  values: ReadonlyMap<string, string>;
}) {
  const identity = identityOf(control);
  const previous = valuesByElement.get(identity) ?? NOTHING;
  const changed = [...new Set([...previous.keys(), ...values.keys()])].filter(name => previous.get(name) !== values.get(name));
  const isSame = changed.length === 0;
  if (isSame) {
    return;
  }

  const isNone = values.size === 0;
  if (isNone) {
    valuesByElement.delete(identity);
  } else {
    valuesByElement.set(identity, values);
  }

  for (const { names, handler } of watchers) {
    const isAsking = changed.some(name => names.has(name));
    if (isAsking) {
      handler();
    }
  }
}

/** Calls `handler` when one of the custom properties changes on any element; returns what stops it. */
export function watchStyles(watcher: {
  names: ReadonlySet<string>;
  handler: () => void;
}) {
  watchers.add(watcher);
  return () => {
    watchers.delete(watcher);
  };
}

function isObject(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

// The value the custom property has for what `control` holds: its own, or the one it inherits.
function inherited({ control, name, native }: {
  control: object | null;
  name: string;
  native: ContainerNative;
}) {
  let current = control;
  while (current !== null) {
    const value = valuesByElement.get(identityOf(current))?.get(name);
    const isFound = value !== undefined;
    if (isFound) {
      return value;
    }

    current = parentOf({
      control: current,
      native
    });
  }

  return undefined;
}

function parentOf({ control, native }: {
  control: object;
  native: ContainerNative;
}) {
  const parent = native.read({
    control,
    property: "parent"
  });
  return isObject(parent) ? parent : null;
}

// Two numbers compare by size when they are of one unit; any other two values only as the same or not.
function compares({ value, test }: {
  value: string;
  test: StyleTest;
}) {
  const isEqual = value === test.value;
  const isOfOneUnit = UNIT.exec(value)?.[0] === UNIT.exec(test.value)?.[0];
  const [actual, target] = isOfOneUnit ? [Number.parseFloat(value), Number.parseFloat(test.value)] : [Number.NaN, Number.NaN];
  const answers: Record<StyleTest["operator"], boolean> = {
    "set": true,
    "=": isEqual,
    "<": actual < target,
    "<=": actual <= target,
    ">": actual > target,
    ">=": actual >= target
  };
  return answers[test.operator];
}

/** Whether a custom property of the container around `control` (the one named, or the nearest element) holds a test; null without one. */
export function isStyled({ control, container, test, native }: {
  control: object;
  container: string;
  test: StyleTest;
  native: ContainerNative;
}) {
  let around = parentOf({
    control,
    native
  });
  while (container !== "" && around !== null && !isContainerNamed({
    control: around,
    name: container
  })) {
    around = parentOf({
      control: around,
      native
    });
  }

  const isMissing = around === null && container !== "";
  if (isMissing) {
    return null;
  }

  const value = inherited({
    control: around,
    name: test.name,
    native
  }) ?? test.fallback;
  return value === undefined ? false : compares({
    value,
    test
  });
}
