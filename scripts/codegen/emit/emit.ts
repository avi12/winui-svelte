import type { Model } from "#scripts/codegen/metadata/model.ts";
import { GENERATED_HEADER } from "#scripts/codegen/emit/shared/constants.ts";
import { quoted } from "#scripts/codegen/emit/shared/imports.ts";
import { codeList, docsUrlOf, NAMESPACE_PREFIX, OWN_PROPERTY_LIMIT } from "#scripts/codegen/emit/shared/docs.ts";
import { holdsItems } from "#scripts/codegen/emit/level/members.ts";
import { componentBindableNames } from "#scripts/codegen/emit/component/hosts.ts";

export { bindingModule } from "#scripts/codegen/emit/shared/constants.ts";
export { displayTypeOf, enumNamesTypeOf, inputTypeOf } from "#scripts/codegen/emit/shared/types.ts";
export { docsUrlOf, memberDocsUrlOf } from "#scripts/codegen/emit/shared/docs.ts";
export { emitLevel } from "#scripts/codegen/emit/level/level.ts";
export { emitDeclaration } from "#scripts/codegen/emit/component/declaration.ts";
export { emitComponent } from "#scripts/codegen/emit/component/component.ts";
export { emitAttachedOwners, emitBindings, emitEnums, emitThemeBrushes } from "#scripts/codegen/emit/files/bindings.ts";

// API.md's table of the components: one row for each, with the props its
// class adds (the rest come from the classes it inherits from) and the
// bindables it has, inherited ones included.
export function emitControlsTable(model: Model) {
  const rows = model.classes.filter(level => level.isComponent).map(level => {
    const own = level.properties.map(property => property.key);
    const shown = codeList(own.slice(0, OWN_PROPERTY_LIMIT));
    const hiddenCount = own.length - OWN_PROPERTY_LIMIT;
    const props = hiddenCount > 0 ? `${shown}, +${hiddenCount} more` : shown;
    const category = level.type.namespace.replace(NAMESPACE_PREFIX, "");
    const hasContent = level.contentProperty !== null || holdsItems(level);
    const content = hasContent ? "yes" : "";
    return `| [\`${level.type.name}\`](${docsUrlOf(level.type)}) | ${category} | ${props} | ${codeList(componentBindableNames(level))} | ${content} |`;
  });
  return [
    "| Component | Namespace | Props it adds | Bindable | Children |",
    "| --- | --- | --- | --- | --- |",
    ...rows
  ].join("\n");
}

export function emitIndex(model: Model) {
  const components = model.classes.filter(level => level.isComponent);
  const lines = [GENERATED_HEADER, ""];
  for (const component of components) {
    const name = component.type.name;
    lines.push(`export { default as ${name} } from "./${name}.svelte";`);
    lines.push(`export type { ${name}ComponentProps } from "./${name}.d.svelte.ts";`);
  }

  return `${lines.join("\n")}\n`;
}

// Every component's props through StrictProps (src/components/strictness.ts):
// tsc fails here on a prop typed any or unknown, naming it.
export function emitStrictness(model: Model) {
  const names = model.classes.filter(level => level.isComponent).map(level => level.type.name);
  const lines = [
    GENERATED_HEADER,
    "",
    `import type { Expect, StrictProps } from "${model.folder === "" ? "" : "../"}../strictness.ts";`,
    `import type { ${names.map(name => `${name}ComponentProps`).join(", ")} } from "./index.ts";`,
    "",
    "export type PropsStrictness = [",
    ...names.map(name => `  Expect<StrictProps<"${name}", ${name}ComponentProps>>,`),
    "];"
  ];
  return `${lines.join("\n")}\n`;
}

export function emitMetadata(model: Model) {
  // WebStorm reads these strings as TypeScript (they begin with `export`) and
  // flags the type `LevelMetadata`, which they define in another string.
  // noinspection JSUnresolvedReference
  const lines = [
    GENERATED_HEADER,
    "",
    "// What each level of the hierarchy adds, and the facts a renderer or a test needs about a component.",
    "export interface LevelMetadata {",
    "  parent: string | null;",
    "  properties: string[];",
    "  events: string[];",
    "  // Each attached prop and the static [owner, setter] it calls.",
    "  attached: Record<string, [string, string]>;",
    "  bindables: string[];",
    "  // Read-only state the control gives back one-way, bound the same way.",
    "  observed: string[];",
    "  contentProperty: string | null;",
    "  isComponent: boolean;",
    "  tag: string;",
    "  namespace: string;",
    "}",
    "",
    "export const levels: Record<string, LevelMetadata> = {"
  ];
  const levelBlocks = model.classes.map(level => [
    `  ${level.type.name}: {`,
    `    parent: ${level.parent === null ? "null" : JSON.stringify(level.parent.type.name)},`,
    `    properties: ${quoted(level.properties.map(property => property.key))},`,
    `    events: ${quoted(level.events.map(event => event.key))},`,
    `    attached: {${level.attached.map(attached => `\n      ${attached.key}: ${quoted([attached.owner.name, attached.setter])}`).join(",")}${level.attached.length === 0 ? "" : "\n    "}},`,
    `    bindables: ${quoted(level.bindables.map(bindable => bindable.key))},`,
    `    observed: ${quoted(level.observed.map(observed => observed.key))},`,
    `    contentProperty: ${level.contentProperty === null ? "null" : JSON.stringify(level.contentProperty)},`,
    `    isComponent: ${level.isComponent},`,
    `    tag: ${JSON.stringify(level.tag)},`,
    `    namespace: ${JSON.stringify(level.type.namespace)}`,
    "  }"
  ].join("\n"));
  lines.push(levelBlocks.join(",\n"), "};", "", "export const excluded: Record<string, string> = {");
  lines.push(model.excluded.map(entry => `  ${JSON.stringify(entry.name)}: ${JSON.stringify(entry.reason)}`).join(",\n"));
  lines.push("};");
  return `${lines.join("\n")}\n`;
}
