import { componentWinmds } from "#scripts/codegen/tables.ts";
import type { AttributeInfo, AttributeValue, TypeInfo } from "#scripts/codegen/metadata/winmd.ts";
import { fullName } from "#scripts/codegen/metadata/winmd.ts";

const ENUM_BASE = "Enum";

export function isEnumType(type: TypeInfo | undefined) {
  return type?.base?.name === ENUM_BASE;
}

export function findAttribute({ attributes, name }: {
  attributes: AttributeInfo[];
  name: string;
}) {
  return attributes.filter(attribute => fullName(attribute.type) === name);
}

export function nameOfString(full: AttributeValue | undefined) {
  const isText = typeof full === "string";
  if (!isText) {
    return null;
  }

  const split = full.lastIndexOf(".");
  return {
    namespace: full.slice(0, split),
    name: full.slice(split + 1)
  };
}

export function folderOf(namespace: string) {
  const extra = componentWinmds.find(entry => namespace === entry.namespace || namespace.startsWith(`${entry.namespace}.`));
  return extra?.folder ?? "";
}
