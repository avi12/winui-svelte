import type { BoxedValue, NativeValue } from "#src/winrt/native-value.js";
import type { CssWinui } from "./native.ts";
import { gridLengthParts, GridUnit } from "#src/components/values/values.js";
import { guarded } from "#src/runtime/ui-errors.js";

/** A WinRT class as the projection exposes it. */
export interface ProjectedType<Instance extends object> {
  readonly prototype: Instance;
}

/** The part of a resource dictionary used here. */
export interface DictionaryLike {
  lookup(key: BoxedValue): BoxedValue;
}

/** The part of a storyboard used here. */
export interface StoryboardLike {
  children: {
    size: number;
    getAt(index: number): object;
  };
  begin(): void;
  pause(): void;
  stop(): void;
}

/** The part of a WinRT list used here. */
export interface ListLike {
  append(item: object): void;
  clear(): void;
  indexOf(item: object): number;
  removeAt(index: number): void;
}

/** Subscribes to an event of a control by name. */
export function subscribeToEvent({ control, event, handler }: {
  control: object;
  event: string;
  handler: () => void;
}) {
  const subscribe = readMember({
    target: control,
    key: `on${event}`
  });
  if (!isEventMethod(subscribe)) {
    return null;
  }

  // Called from native code: an exception that escapes would end the process
  const unsubscribe = subscribe.call(
    control, guarded({
      origin: `style event "${event}"`,
      callback: handler
    })
  );
  return typeof unsubscribe === "function" ? () => unsubscribe() : null;
}

// Runs `run` now on a loaded control, else when it loads; returns what stops waiting.
/** Runs a callback once the element is loaded. */
export function whenLoaded({ control, run }: {
  control: object;
  run: () => void;
}) {
  const isLoaded = readMember({
    target: control,
    key: "isLoaded"
  }) === true;
  if (isLoaded) {
    run();
    return () => undefined;
  }

  const unsubscribe = subscribeToEvent({
    control,
    event: "Loaded",
    handler: run
  });
  return () => unsubscribe?.();
}

// A WinUI property's name as its projected member (`OpacityTransition` is `opacityTransition`).
/** A member of an object by name. */
export function memberOf(property: string) {
  return `${property.charAt(0).toLowerCase()}${property.slice(1)}`;
}

/** Whether a value is an object. */
export function isRecord(value: NativeValue): value is Record<string, NativeValue> {
  return (typeof value === "object" || typeof value === "function") && value !== null;
}

/** Reads a member of a value that may not be an object. */
export function readMember({ target, key }: {
  target: NativeValue;
  key: string;
}) {
  return isRecord(target) ? target[key] : undefined;
}

/** Whether a value is a resource dictionary. */
export function isDictionary(value: NativeValue): value is DictionaryLike {
  return isRecord(value) && typeof value["lookup"] === "function";
}

/** Whether a value is a list. */
export function isList(value: NativeValue): value is ListLike {
  return isRecord(value) && ["append", "clear", "indexOf", "removeAt"].every(method => typeof value[method] === "function");
}

function isEventMethod(value: NativeValue): value is (handler: () => void) => NativeValue {
  return typeof value === "function";
}

const GRID_UNIT_NAMES = new Map<string, keyof CssWinui["GridUnitType"]>([
  [GridUnit.AUTO, "Auto"],
  [GridUnit.PIXEL, "Pixel"],
  [GridUnit.STAR, "Star"]
]);

// "Auto", "*", "2*" or pixels, as WinUI's GridLength.
/** The WinUI grid length of a track. */
export function gridLength({ winui, text }: {
  winui: CssWinui;
  text: string;
}) {
  const { unit, value } = gridLengthParts(text);
  return {
    value,
    gridUnitType: winui.GridUnitType[GRID_UNIT_NAMES.get(unit) ?? "Pixel"]
  };
}
