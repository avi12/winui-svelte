import type { Model } from "#scripts/codegen/metadata/model.ts";
import { bindingClasses, enumsOf } from "#scripts/codegen/metadata/model.ts";
import { extraBindings, renamedEnums } from "#scripts/codegen/tables.ts";
import type { TypeName } from "#scripts/codegen/metadata/winmd.ts";
import { fullName } from "#scripts/codegen/metadata/winmd.ts";
import { bindingModule, GENERATED_HEADER } from "#scripts/codegen/emit/shared/constants.ts";
import { enumInputTypes, enumName, publicEnumName } from "#scripts/codegen/emit/shared/types.ts";

// The one module every generated file imports the bindings from.
export function emitBindings(model: Model) {
  const lines = [GENERATED_HEADER, ""];
  for (const type of bindingClasses(model)) {
    lines.push(`export { ${type.name} } from "${bindingModule(type)}";`);
  }

  const isExtra = model.folder !== "";
  if (isExtra) {
    lines.push("export * from \"../bindings.ts\";");
  }

  for (const extra of isExtra ? [] : extraBindings) {
    const isAliased = extra.alias !== undefined;
    const exported = isAliased ? `${extra.name} as ${extra.alias}` : extra.name;
    lines.push(`export { ${exported} } from "${extra.module}";`);
  }

  const names = new Map<string, string>();
  for (const type of bindingClasses(model)) {
    const other = names.get(type.name);
    const isDuplicate = other !== undefined;
    if (isDuplicate) {
      throw new Error(`${other} and ${fullName(type)} share a name in the bindings; alias one in tables.ts`);
    }

    names.set(type.name, fullName(type));
  }

  return `${lines.join("\n")}\n`;
}

const ATTACHED_OWNERS_MODULE = "owners";

// The modules the attached properties are written through, one per owner
// (attachedOwners in tables.ts), and the table that imports them by name. No
// component imports either: the compiler has a component whose markup names
// an attached prop load its owner first (preloadAttachedOwners), so the owner's
// bindings and the enums its setters take load only for an app that sets them.
export function emitAttachedOwners(model: Model) {
  const owners = new Map<string, Map<string, TypeName>>();
  for (const attached of model.classes.flatMap(level => level.attached)) {
    const owner = new Map<string, TypeName>([[attached.owner.name, attached.owner]]);
    const exported = owners.get(attached.owner.name) ?? owner;
    const isEnum = enumInputTypes.has(attached.kind);
    if (isEnum) {
      exported.set(enumName(attached), attached.enumType ?? attached.owner);
    }

    owners.set(attached.owner.name, exported);
  }

  const modules = [...owners].map(([owner, exported]) => ({
    owner,
    text: [
      GENERATED_HEADER,
      "",
      ...[...exported].map(([name, type]) => `export { ${name} } from "${bindingModule(type)}";`),
      ""
    ].join("\n")
  }));
  const hasOwners = modules.length > 0;
  if (!hasOwners) {
    return modules;
  }

  return [...modules, {
    owner: ATTACHED_OWNERS_MODULE,
    text: [
      GENERATED_HEADER,
      "",
      "export const attachedOwners = {",
      modules.map(({ owner }) => `  ${owner}: () => import("./${owner}.ts")`).join(",\n"),
      "};",
      "",
      "export type AttachedModules = {",
      "  [Name in keyof typeof attachedOwners]: Awaited<ReturnType<(typeof attachedOwners)[Name]>>;",
      "};",
      ""
    ].join("\n")
  }];
}

// The public enum module (`winui-svelte/enums`): each enum a prop takes, re-exported
// from its own bindings module, so it is one name for the value and its type
// and an app bundles only the enums it imports.
const THEME_BRUSH_EXPORT = "export { ThemeBrush } from \"./theme-brushes.ts\";";

export function emitEnums(model: Model) {
  const imports: string[] = [];
  const exports: string[] = [];
  const names: string[] = [];
  for (const type of enumsOf(model)) {
    const publicName = renamedEnums.get(type.name);
    const isRenamed = publicName !== undefined;
    const exported = isRenamed ? `${type.name} as ${publicName}` : type.name;
    const source = bindingModule(type);
    imports.push(`import type { ${exported} } from "${source}";`);
    exports.push(`export { ${exported} } from "${source}";`);
    names.push(`export type ${publicEnumName(type.name)}Name = keyof typeof ${publicEnumName(type.name)};`);
  }

  const lines = [GENERATED_HEADER, "", ...imports, "", ...exports, THEME_BRUSH_EXPORT, "", ...names];
  return `${lines.join("\n")}\n`;
}

// The brushes WinUI's theme defines (src/css/winui-resources.g.json, read
// through the CSS layer's catalogue): a brush prop's named choices.
export function emitThemeBrushes(keys: readonly string[]) {
  const members = [...keys].sort().map(key => `  ${key}: "${key}"`);
  return [
    GENERATED_HEADER,
    "",
    "/**",
    " * The brushes WinUI's theme defines, by resource key: the named choices a",
    " * brush prop takes besides a color (`AcrylicBackgroundFillColorDefaultBrush`)",
    " */",
    `export const ThemeBrush = {\n${members.join(",\n")}\n} as const;`,
    "",
    "/** One of `ThemeBrush`'s keys */",
    "export type ThemeBrush = (typeof ThemeBrush)[keyof typeof ThemeBrush];",
    ""
  ].join("\n");
}
