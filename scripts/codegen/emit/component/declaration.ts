import type { ClassModel } from "#scripts/codegen/metadata/model.ts";
import { GENERATED_HEADER, ITEMS_FOLDER, OVERLAY_FOLDER } from "#scripts/codegen/emit/shared/constants.ts";
import { typeDocLines } from "#scripts/codegen/emit/shared/docs.ts";
import { componentBindableNames, hostOf, overlayOf } from "#scripts/codegen/emit/component/hosts.ts";

function emitOverlayDeclaration({ level, overlay }: {
  level: ClassModel;
  overlay: NonNullable<ReturnType<typeof overlayOf>>;
}) {
  const name = level.type.name;
  const bindings = componentBindableNames(level).map(key => `"${key}"`).join(" | ");
  return `${[
    GENERATED_HEADER,
    "",
    `import type { ${name}ComponentProps as ${name}ControlProps } from "./controls/${name}.svelte.ts";`,
    `import type { ${overlay.props} } from "${OVERLAY_FOLDER}/overlay-props.ts";`,
    "import type { Component } from \"svelte\";",
    "",
    `/** The props of \`${name}\`: the control's, \`open\` and \`target\`. */`,
    `export type ${name}ComponentProps = ${overlay.props}<${name}ControlProps>;`,
    "",
    ...typeDocLines(level),
    `declare const ${name}: Component<${name}ComponentProps, Record<string, never>, ${bindings}>;`,
    `export default ${name};`
  ].join("\n")}\n`;
}

export function emitDeclaration(level: ClassModel) {
  const name = level.type.name;
  const overlay = overlayOf(name);
  const isOverlay = overlay !== undefined;
  if (isOverlay) {
    return emitOverlayDeclaration({
      level,
      overlay
    });
  }

  const host = hostOf(name);
  const isHosted = host !== undefined;
  if (isHosted) {
    return `${[
      GENERATED_HEADER,
      "",
      `import type { ${name}ComponentProps as ${name}ControlProps } from "./controls/${name}.svelte.ts";`,
      `import type { ${host.component}, ${host.props} } from "${ITEMS_FOLDER}/items-props.ts";`,
      "",
      `/** The props of \`${name}\`, generic over the items it shows. */`,
      `export type ${name}ComponentProps<Item = object> = ${host.props}<Item, ${name}ControlProps>;`,
      "",
      ...typeDocLines(level),
      `declare const ${name}: ${host.component}<${name}ControlProps>;`,
      `export default ${name};`
    ].join("\n")}\n`;
  }

  const bindings = componentBindableNames(level).map(key => `"${key}"`).join(" | ");
  return `${[
    GENERATED_HEADER,
    "",
    `import type { ${name}ComponentProps } from "./controls/${name}.svelte.ts";`,
    "import type { Component } from \"svelte\";",
    "",
    `export type { ${name}ComponentProps };`,
    "",
    ...typeDocLines(level),
    `declare const ${name}: Component<${name}ComponentProps, Record<string, never>, ${bindings === "" ? "\"\"" : bindings}>;`,
    `export default ${name};`
  ].join("\n")}\n`;
}
