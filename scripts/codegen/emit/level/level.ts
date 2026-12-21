import type { ClassModel } from "#scripts/codegen/metadata/model.ts";
import { constructedClasses, extendedClasses, settledOnFirstLoad, widthHeldWhileOpen } from "#scripts/codegen/tables.ts";
import { kebabCase } from "#src/renderer/tree/markup.js";
import { GENERATED_HEADER, sorted } from "#scripts/codegen/emit/shared/constants.ts";
import { importLine, LevelImports } from "#scripts/codegen/emit/shared/imports.ts";
import { typeDocLines } from "#scripts/codegen/emit/shared/docs.ts";
import { emitLevelBody } from "#scripts/codegen/emit/level/bodies.ts";

// A level of an extra package is one folder deeper than the shared modules
// (convert.ts, runtime.ts...) it imports.
export function sharedRoot(level: ClassModel) {
  const isExtra = level.folder !== "";
  return isExtra ? "../" : "";
}

// Where a level imports its parent's link from: beside it, or in the WinUI folder.
function parentModule({ level, parent }: {
  level: ClassModel;
  parent: string;
}) {
  let ancestor = level.parent;
  while (ancestor !== null && ancestor.type.name !== parent) {
    ancestor = ancestor.parent;
  }

  const isBeside = ancestor === null || ancestor.folder === level.folder;
  return isBeside ? `./${parent}.svelte.ts` : `${sharedRoot(level)}../controls/${parent}.svelte.ts`;
}

function emitLevelImports({ level, imports }: {
  level: ClassModel;
  imports: LevelImports;
}) {
  const name = level.type.name;
  const extras = extrasOf(level);
  const hasExtras = extras !== null;
  const isNamedProps = constructedClasses.has(name);
  const isLinked = hasExtras && !isNamedProps;
  const hasObserved = level.observed.length > 0;
  const root = sharedRoot(level);
  const extension = `${root}../../extensions/${kebabCase(name)}.ts`;
  const lines = [
    ...importLine({
      names: imports.convert,
      from: `${root}../../convert.ts`
    }),
    ...importLine({
      names: imports.convertTypes,
      from: `${root}../../convert.ts`,
      isType: true
    }),
    ...isLinked ? importLine({
      names: [`link${extras}`],
      from: extension
    }) : [],
    ...hasExtras ? importLine({
      names: [extras],
      from: isNamedProps ? `${root}../../constructed.ts` : extension,
      isType: true
    }) : [],
    ...importLine({
      names: hasObserved ? ["observe"] : [],
      from: `${root}../../observed.ts`
    }),
    ...importLine({
      names: settledOnFirstLoad.has(name) ? ["settleStatesOnFirstLoad"] : [],
      from: `${root}../../settled-states.ts`
    }),
    ...importLine({
      names: widthHeldWhileOpen.has(name) ? ["holdWidthWhileOpen"] : [],
      from: `${root}../../held-width.ts`
    }),
    ...importLine({
      names: ["Linker"],
      from: `${root}../../runtime.svelte.ts`
    }),
    ...importLine({
      names: imports.bindingValues,
      from: "../bindings.ts"
    }),
    ...importLine({
      names: [name, ...imports.bindingTypes],
      from: "../bindings.ts",
      isType: true
    }),
    ...sorted(imports.eventArguments.keys()).flatMap(argument => importLine({
      names: [argument],
      from: imports.eventArguments.get(argument) ?? "",
      isType: true
    }))
  ];
  for (const parent of imports.parents) {
    const module = parentModule({
      level,
      parent
    });
    lines.push(`import { link${parent} } from "${module}";`);
    lines.push(
      ...importLine({
        names: [`${parent}Bound`, `${parent}Props`],
        from: module,
        isType: true
      })
    );
  }

  const hasSnippets = level.declaresContent || level.holdsItems || level.slots.length > 0;
  lines.push(
    ...importLine({
      names: hasSnippets ? ["Snippet"] : [],
      from: "svelte",
      isType: true
    })
  );
  return lines;
}

// A hand-written extension adds the props the metadata cannot give
// (extendedClasses in tables.ts): its props mix into this level's.
function extrasOf(level: ClassModel) {
  const name = level.type.name;
  const constructed = constructedClasses.get(name);
  const isConstructed = constructed !== undefined;
  if (isConstructed) {
    return constructed.props;
  }

  return extendedClasses.has(name) ? `${name}Extras` : null;
}

function boundTypeOf(level: ClassModel) {
  const name = level.type.name;
  const parentName = level.parent?.type.name;
  const boundKeys = [...level.bindables, ...level.observed];
  const boundMembers = boundKeys.map(bound => `"${bound.key}"`).join(" | ");
  const ownBound = boundKeys.length === 0 ? null : `Pick<${name}Props, ${boundMembers}>`;
  const parentBound = parentName === undefined ? null : `${parentName}Bound`;
  return [parentBound, ownBound].filter(part => part !== null).join(" & ") || "Record<never, never>";
}

// What a component's attachment calls: it links the control and hands back
// what unlinks it.
function emitConnector(name: string) {
  return [
    "",
    `export function connect${name}(`,
    `  control: ${name},`,
    `  props: ${name}Props,`,
    `  bound: ${name}Bound`,
    ") {",
    "  const link = new Linker();",
    `  link${name}(control, props, bound, link);`,
    "  return () => link.dispose();",
    "}"
  ];
}

// The imports every level of its kind takes, beyond those its members note.
function noteLevelImports({ level, imports }: {
  level: ClassModel;
  imports: LevelImports;
}) {
  const parentName = level.parent?.type.name;
  if (parentName !== undefined) {
    imports.parents.add(parentName);
  }

  const isRoot = level.parent === null;
  if (isRoot) {
    imports.convert.add("setAttached");
    imports.convertTypes.add("AttachedInput");
  }

  if (level.isComponent) {
    imports.convertTypes.add("ElementProps");
  }
}

// What the level's props interface extends: its parent's props and its extras.
function propsExtendsOf(level: ClassModel) {
  const parentName = level.parent?.type.name;
  const ownExtras = constructedClasses.has(level.type.name) ? null : extrasOf(level);
  const extended = [parentName === undefined ? null : `${parentName}Props`, ownExtras].filter(part => part !== null);
  return extended.length === 0 ? "" : ` extends ${extended.join(", ")}`;
}

// The `ComponentProps` type of a component level: here, not in the
// component's .d.svelte.ts, as the Svelte language server reads
// `./X.d.svelte.ts` imported from X.svelte as X.svelte itself, which exports
// only the component.
function componentPropsLines(level: ClassModel) {
  if (!level.isComponent) {
    return [];
  }

  const name = level.type.name;
  const extras = constructedClasses.has(name) ? ` & ${extrasOf(level) ?? ""}` : "";
  return [`export type ${name}ComponentProps = ${name}Props & ElementProps${extras};`, ""];
}

// The level's link function: its parent's link and extras, then its own body.
function linkFunctionLines({ level, body }: {
  level: ClassModel;
  body: readonly string[];
}) {
  const name = level.type.name;
  const parentName = level.parent?.type.name;
  const extras = extrasOf(level);
  const isExtrasLinked = extras !== null && !constructedClasses.has(name);
  const isBoundUsed = level.parent !== null || level.bindables.length > 0 || level.observed.length > 0;
  return [
    `export function link${name}(`,
    `  control: ${name},`,
    `  props: ${name}Props,`,
    `  ${isBoundUsed ? "bound" : "_bound"}: ${name}Bound,`,
    "  link: Linker",
    ") {",
    ...parentName === undefined ? [] : [`  link${parentName}(control, props, bound, link);`],
    ...isExtrasLinked ? [`  link${extras}({ control, props, link });`] : [],
    ...body,
    ...settledOnFirstLoad.has(name) ? ["", "  settleStatesOnFirstLoad({ link, control });"] : [],
    ...widthHeldWhileOpen.has(name) ? ["", "  holdWidthWhileOpen({ link, control });"] : [],
    "}"
  ];
}

export function emitLevel(level: ClassModel) {
  const name = level.type.name;
  const imports = new LevelImports();
  noteLevelImports({
    level,
    imports
  });
  const { members, body } = emitLevelBody({
    level,
    imports
  });
  const lines = [
    GENERATED_HEADER,
    "",
    ...emitLevelImports({
      level,
      imports
    }),
    "",
    ...typeDocLines(level),
    `export interface ${name}Props${propsExtendsOf(level)} {`,
    ...members,
    "}",
    "",
    `export type ${name}Bound = ${boundTypeOf(level)};`,
    "",
    ...componentPropsLines(level),
    ...linkFunctionLines({
      level,
      body
    }),
    ...level.isComponent ? emitConnector(name) : []
  ];
  return `${lines.join("\n")}\n`;
}
