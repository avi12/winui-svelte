import type { CssNative } from "#src/css/runtime/engine/runtime-types.js";
import { guarded } from "#src/runtime/ui-errors.js";
import type { NativeValue } from "#src/winrt/native-value.js";

type Callable = (...args: unknown[]) => NativeValue;

function isCallable(value: NativeValue): value is Callable {
  return typeof value === "function";
}

function isObject(value: NativeValue): value is object {
  return (typeof value === "object" && value !== null) || isCallable(value);
}

/** What watching a control needs. */
export interface Watched {
  readonly native: CssNative;
  readonly control: object;
  readonly changed: () => void;
}

/**
 * Calls `changed` whenever a dependency property of the control changes, for a
 * property WinUI has no event for. Returns what stops it, or null when the
 * control has no such property.
 */
function watchProperty({ native, control, changed, property }: Watched & {
  /** The property's name on the control, `isReadOnly`. */
  property: string;
}) {
  const type = native.read({
    control,
    property: "constructor"
  });
  const key = isObject(type) ? native.read({
    control: type,
    property: `${property}Property`
  }) : undefined;
  const register = native.read({
    control,
    property: "registerPropertyChangedCallback"
  });
  const canWatch = isObject(key) && isCallable(register);
  if (!canWatch) {
    return null;
  }

  // Called from native code: an exception that escapes would end the process
  const token = register.call(
    control, key, guarded({
      origin: `property "${property}"`,
      callback: () => changed()
    })
  );
  return () => {
    const unregister = native.read({
      control,
      property: "unregisterPropertyChangedCallback"
    });
    if (isCallable(unregister)) {
      unregister.call(control, key, token);
    }
  };
}

/** Watches every property and event of the control among the names given; returns what stops each. */
export function watchAll({ properties = [], events = [], ...watched }: Watched & {
  properties?: readonly string[];
  events?: readonly string[];
}) {
  const { native, control, changed } = watched;
  return [
    ...properties.flatMap(property => watchProperty({
      ...watched,
      property
    }) ?? []),
    ...events.flatMap(event => native.subscribe(control, event, changed) ?? [])
  ];
}

/**
 * Watches a property an element inherits, on the element and on each one that
 * holds it: WinUI says that a value changed only where it was set. The holders
 * are looked up again when the element loads.
 */
export function watchInherited({ native, control, changed, property }: Watched & {
  property: string;
}) {
  const stops: (() => void)[] = [];
  function stop() {
    for (const each of stops.splice(0)) {
      each();
    }
  }

  function follow() {
    stop();
    let holder: NativeValue = control;
    while (isObject(holder)) {
      stops.push(
        ...[watchProperty({
        native,
        control: holder,
        changed,
        property
      }) ?? []].flat()
      );
      holder = native.read({
        control: holder,
        property: "parent"
      });
    }
  }

  follow();
  const unwatch = native.subscribe(control, "Loaded", () => {
    follow();
    changed();
  });
  return [stop, ...unwatch === null ? [] : [unwatch]];
}
