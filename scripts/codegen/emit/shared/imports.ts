import type { AttachedModel } from "#scripts/codegen/metadata/model.ts";
import type { PropertyKind } from "#scripts/codegen/tables.ts";
import type { TypeName } from "#scripts/codegen/metadata/winmd.ts";
import { sorted } from "#scripts/codegen/emit/shared/constants.ts";
import { converterOf, enumInputTypes, enumName, inputTypeOf } from "#scripts/codegen/emit/shared/types.ts";

// The lint rule breaks an import of more names than this onto lines of its own.
const MAX_SINGLE_LINE_IMPORTS = 4;

const MAX_LINE_LENGTH = 120;

export class LevelImports {
  readonly bindingValues = new Set<string>();
  readonly bindingTypes = new Set<string>();
  readonly convert = new Set<string>();
  readonly convertTypes = new Set<string>();
  readonly parents = new Set<string>();
  // The classes an event's arguments are typed as, by name, and the module of each.
  readonly eventArguments = new Map<string, string>();

  // A property the component writes: what it only reads, and the converter it
  // writes through.
  note(property: {
    kind: PropertyKind;
    enumType: TypeName | null;
    key: string;
  }) {
    this.noteReadOnly(property);
    const isEnum = enumInputTypes.has(property.kind);
    if (isEnum) {
      this.convert.add("enumValue");
      return;
    }

    const converter = converterOf(property);
    const hasConverter = converter !== undefined;
    if (hasConverter) {
      this.convert.add(converter.convert);
    }
  }

  // An attached property the component writes in a module of its own: the
  // enum its value is converted through is named by type only.
  noteLazy(attached: AttachedModel) {
    const isEnum = enumInputTypes.has(attached.kind);
    if (!isEnum) {
      this.note(attached);
      return;
    }

    const name = enumName(attached);
    const isValueAlready = this.bindingValues.has(name);
    this.note(attached);

    if (attached.isLowercase === true) {
      this.convert.add("lowercaseMember");
    }

    this.bindingTypes.add(name);

    if (!isValueAlready) {
      this.bindingValues.delete(name);
    }
  }

  // A property the component only reads: its type is named, and nothing
  // converts a value written to it.
  noteReadOnly({ kind, enumType, key }: {
    kind: PropertyKind;
    enumType: TypeName | null;
    key: string;
  }) {
    const enumInput = enumInputTypes.get(kind);
    const isEnum = enumInput !== undefined;
    if (isEnum) {
      this.bindingValues.add(enumName({ enumType }));
      this.convertTypes.add(enumInput);
      return;
    }

    const inputType = inputTypeOf({
      kind,
      key
    });
    const hasInputType = inputType !== undefined;
    if (hasInputType) {
      this.convertTypes.add(inputType);
    }
  }
}

export function importLine({ names, from, isType = false }: {
  names: Iterable<string>;
  from: string;
  isType?: boolean;
}) {
  const list = sorted(names);
  const isEmpty = list.length === 0;
  if (isEmpty) {
    return [];
  }

  const keyword = isType ? "import type" : "import";
  const singleLine = `${keyword} { ${list.join(", ")} } from "${from}";`;
  const isTooLong = list.length > MAX_SINGLE_LINE_IMPORTS || singleLine.length > MAX_LINE_LENGTH;
  if (isTooLong) {
    return [`${keyword} {`, list.map(name => `  ${name}`).join(",\n"), `} from "${from}";`];
  }

  return [singleLine];
}

export function quoted(values: string[]) {
  return `[${values.map(value => JSON.stringify(value)).join(", ")}]`;
}
