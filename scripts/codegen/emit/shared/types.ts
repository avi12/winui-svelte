import type { AttachedModel, ClassModel, EventModel, PropertyModel } from "#scripts/codegen/metadata/model.ts";
import type { SlotKind } from "#scripts/codegen/metadata/model.ts";
import { narrowedObjectInputs, PropertyKind, renamedEnums } from "#scripts/codegen/tables.ts";
import type { TypeName } from "#scripts/codegen/metadata/winmd.ts";
import { bindingModule } from "#scripts/codegen/emit/shared/constants.ts";
import { converters, plainTypes } from "#scripts/codegen/emit/shared/converters.ts";
import type { LevelImports } from "#scripts/codegen/emit/shared/imports.ts";

// The input type of an enum prop: one member by name or value, and for a flag
// enum a list of names too.
export const enumInputTypes = new Map<PropertyKind, string>([
  [PropertyKind.ENUM, "EnumInput"],
  [PropertyKind.FLAGS, "FlagsInput"]
]);

export function publicEnumName(name: string) {
  return renamedEnums.get(name) ?? name;
}

/** The name, in winui-svelte/enums, of the union of an enum prop's member names; undefined if it is no enum */
export function enumNamesTypeOf(property: {
  kind: PropertyKind;
  enumType: TypeName | null;
}) {
  const { enumType } = property;
  const isEnum = enumInputTypes.has(property.kind) && enumType !== null;
  return isEnum ? `${publicEnumName(enumType.name)}Name` : undefined;
}

export function enumName({ enumType }: { enumType: TypeName | null }) {
  const isEnum = enumType !== null;
  if (!isEnum) {
    throw new Error("an enum property names no enum");
  }

  return enumType.name;
}

// The conversion an Object prop gets for the narrower input type
// narrowedObjectInputs gives it, when objectOf is not the one.
const narrowedConverters = new Map<string, string>([
  ["CollectionInput", "collectionOf"]
]);

// What a prop is written through: its kind's converter, or for an Object prop
// the narrower input type narrowedObjectInputs gives it and that type's
// conversion.
export function converterOf({ kind, key }: {
  kind: PropertyKind;
  key: string;
}) {
  const converter = converters.get(kind);
  const isObject = kind === PropertyKind.OBJECT;
  const narrowed = isObject ? narrowedObjectInputs.get(key) : undefined;
  const isNarrowed = converter !== undefined && narrowed !== undefined;
  if (!isNarrowed) {
    return converter;
  }

  return {
    ...converter,
    inputType: narrowed,
    convert: narrowedConverters.get(narrowed) ?? converter.convert
  };
}

// The input type a converted prop takes.
export function inputTypeOf(property: {
  kind: PropertyKind;
  key: string;
}) {
  return converterOf(property)?.inputType;
}

// The type an editor names beside a prop: the input type, or the enum, or the plain type.
export function displayTypeOf(property: {
  kind: PropertyKind;
  key: string;
  enumType: TypeName | null;
}) {
  const isEnum = enumInputTypes.has(property.kind);
  if (isEnum) {
    return publicEnumName(enumName(property));
  }

  return inputTypeOf(property) ?? plainTypes.get(property.kind);
}

export function propertyType({ property, className }: {
  property: PropertyModel;
  className: string;
}) {
  const enumInput = enumInputTypes.get(property.kind);
  const isEnum = enumInput !== undefined;
  if (isEnum) {
    return `${enumInput}<typeof ${enumName(property)}>`;
  }

  const inputType = inputTypeOf(property);
  const hasInputType = inputType !== undefined;
  if (hasInputType) {
    return inputType;
  }

  return plainTypes.get(property.kind) ?? `${className}["${property.key}"]`;
}

// What a prop is declared as: its property's type, and a snippet too when a
// <property> element can fill it.
export function memberType({ property, className, isSlot }: {
  property: PropertyModel;
  className: string;
  isSlot: boolean;
}) {
  const type = propertyType({
    property,
    className
  });
  return isSlot ? `${type} | Snippet` : type;
}

export function slotKeysOf({ level, kind }: {
  level: ClassModel;
  kind: SlotKind;
}) {
  return new Set(level.slots.filter(slot => slot.kind === kind).map(slot => slot.key));
}

export function valueExpression({ kind, enumType, key, isLowercase = false }: {
  kind: PropertyKind;
  enumType: TypeName | null;
  key: string;
  isLowercase?: boolean | undefined;
}) {
  const isEnum = enumInputTypes.has(kind);
  if (isEnum) {
    const table = enumName({ enumType });
    const input = isLowercase ? `lowercaseMember({ table: ${table}, input: value })` : "value";
    return `enumValue({ table: ${enumName({ enumType })}, input: ${input} })`;
  }

  const converter = converterOf({
    kind,
    key
  });
  const hasConverter = converter !== undefined;
  if (!hasConverter) {
    return "value";
  }

  const argument = converter.isOwned ? `{ input: value, owner: control, property: "${key}" }` : "value";
  return `${converter.convert}(${argument})`;
}

export function attachedType(attached: AttachedModel) {
  const enumInput = enumInputTypes.get(attached.kind);
  const isEnum = enumInput !== undefined;
  if (isEnum) {
    const table = enumName(attached);
    const lowercase = attached.isLowercase === true ? ` | Lowercase<keyof typeof ${table}>` : "";
    return `${enumInput}<typeof ${table}>${lowercase}`;
  }

  const inputType = inputTypeOf(attached);
  const hasInputType = inputType !== undefined;
  if (hasInputType) {
    return inputType;
  }

  return plainTypes.get(attached.kind) ?? `Parameters<typeof ${attached.owner.name}.${attached.setter}>[1]`;
}

// The handler a prop takes: (sender, arguments) typed from the event's
// delegate, or whatever the binding says when the delegate is another shape.
export function eventType({ event, className, imports }: {
  event: EventModel;
  className: string;
  imports: LevelImports;
}) {
  const { argsType } = event;
  const isUntyped = argsType === undefined;
  if (isUntyped) {
    return `Parameters<${className}["on${event.winName}"]>[0]`;
  }

  imports.eventArguments.set(argsType.name, bindingModule(argsType));
  imports.convertTypes.add("EventArguments");
  return `(sender: ${className}, args: EventArguments<${argsType.name}>) => void`;
}

// A property the control takes just as the prop gives it: no conversion.
export function isPlainProperty(property: PropertyModel) {
  return !property.isContent && valueExpression(property) === "value";
}

// The converter a property is written through, when it reads only the value:
// not an enum's table, and not one that also needs the control.
export function plainConverterOf(property: PropertyModel) {
  const converter = converterOf(property);
  const isUnconvertible = property.isContent || enumInputTypes.has(property.kind) || converter?.isOwned === true
    || converter?.isBoxed === true;
  return isUnconvertible ? null : converter?.convert ?? null;
}
