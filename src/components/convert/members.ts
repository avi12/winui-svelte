import type { ObjectInput } from "#src/components/values/value-types.js";
import { boxed } from "#src/renderer/host/values/values.js";
import type { BoxedValue } from "#src/winrt/native-value.js";
import { cornerSides, gridLengthParts, GridUnit, thicknessSides } from "#src/components/values/values.js";
import { GridUnitType } from "#src/components/generated/bindings.js";
import type { EnumInput, FlagsInput, GridLengthValue } from "./input-types.ts";
import type { NativeValue } from "#src/winrt/native-value.js";
import { read } from "#src/renderer/host/values/reflect.js";
import type { CornerRadiusInput, ThicknessInput } from "#src/components/values/values.js";

export declare const projection: unique symbol;

// Built when used, not at import: a table that names a binding at the top
// level keeps that binding in the bundle of every app that imports this module.
function gridUnitTypes() {
  return new Map<GridUnit, GridUnitType>([
    [GridUnit.AUTO, GridUnitType.Auto],
    [GridUnit.PIXEL, GridUnitType.Pixel],
    [GridUnit.STAR, GridUnitType.Star]
  ]);
}

/** Whether a value is a list. */
function isList<Table extends Record<string, number>>(input: FlagsInput<Table>): input is readonly (keyof Table)[] {
  return Array.isArray(input);
}

// Curried: a type predicate cannot name a member of a destructured parameter.
function isMemberOf<Table extends Record<string, number>>(table: Table) {
  return (name: string): name is keyof Table & string => name in table;
}

/**
 * The member of an enum table that a prop spelled in lowercase stands for
 * (`live="polite"` is `Polite`); the exact names and the values pass.
 *
 * @throws {RangeError} When no member has the name, whatever its case.
 */
export function lowercaseMember<Table extends Record<string, number>>({ table, input }: {
  table: Table;
  input: EnumInput<Table> | Lowercase<keyof Table & string>;
}) {
  if (typeof input === "number") {
    return input;
  }

  const spelled = String(input).toLowerCase();
  const member = Object.keys(table).filter(isMemberOf(table)).find(name => name.toLowerCase() === spelled);
  if (member === undefined) {
    throw new RangeError(`${JSON.stringify(input)} is not one of ${Object.keys(table).join(", ")}`);
  }

  return member;
}

/**
 * A member of the enum table by name or value, or a flag enum's list of names
 * as their bits combined; throws a `RangeError` naming the members for
 * anything else.
 */
export function enumValue<Table extends Record<string, number>>({ table, input, prop }: {
  table: Table;
  input: FlagsInput<Table>;
  /** The prop that holds the value, named in the error. */
  prop?: string;
}) {
  const members: NativeValue[] = Object.values(table);
  // The bindings type a flag enum as its single members, while WinUI takes
  // any combination of their bits.
  function isValue(value: NativeValue): value is Table[keyof Table] {
    return members.includes(value) || isList(input);
  }

  let bits = 0;
  for (const part of isList(input) ? input : [input]) {
    const value = typeof part === "number" ? part : read(table, String(part));
    const isMember = members.includes(value);
    if (!isMember) {
      const subject = prop === undefined ? "" : `${prop}: `;
      throw new RangeError(`${subject}${JSON.stringify(part)} is not one of ${Object.keys(table).join(", ")}`);
    }

    bits = (bits | Number(value)) >>> 0;
  }

  if (isValue(bits)) {
    return bits;
  }

  throw new RangeError(String(input));
}

/** A thickness prop as the bindings' `Thickness`. */
export function thicknessOf(input: ThicknessInput) {
  const [left, top, right, bottom] = thicknessSides(input);
  return {
    left,
    top,
    right,
    bottom
  };
}

/** A corner radius prop as the bindings' `CornerRadius`. */
export function cornerRadiusOf(input: CornerRadiusInput) {
  const [topLeft, topRight, bottomRight, bottomLeft] = cornerSides(input);
  return {
    topLeft,
    topRight,
    bottomRight,
    bottomLeft
  };
}

// The bindings' member for a parsed kind; a kind the table lacks is a bug here.
/** The member of a WinRT enum that a name or number stands for. */
export function nativeMember<Key extends string, Member>({ table, key }: {
  table: ReadonlyMap<Key, Member>;
  key: Key;
}) {
  const member = table.get(key);
  const isKnown = member !== undefined;
  if (!isKnown) {
    throw new RangeError(`no bindings member for ${key}`);
  }

  return member;
}

/**
 * A grid length prop as the bindings' `GridLength`; it also reads a track of
 * a Grid's `columns` or `rows` text, which `gridLengthParts` checks.
 */
export function gridLengthOf(input: number | string | GridLengthValue) {
  const isGridLength = typeof input === "object";
  if (isGridLength) {
    return input;
  }

  const parts = gridLengthParts(input);
  return {
    value: parts.value,
    gridUnitType: nativeMember({
      table: gridUnitTypes(),
      key: parts.unit
    })
  };
}


/**
 * A property of type object takes only a boxed value: a string, number or
 * boolean is boxed, anything else is the WinRT object it already is.
 */
export function objectOf(input: ObjectInput) {
  const isBoxable = typeof input === "string" || typeof input === "boolean" || typeof input === "number";
  return isBoxable ? boxed(input) : input;
}

/**
 * An object property read back, for a bindable prop: the bindings type it
 * unknown (an IInspectable they cannot name). A value no prop could have set
 * reads as null.
 */
export function objectInputOf(value: BoxedValue) {
  const isObjectInput =
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "object" ||
    typeof value === "function";
  return isObjectInput ? value : null;
}
