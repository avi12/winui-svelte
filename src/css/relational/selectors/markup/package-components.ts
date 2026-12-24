import { levels } from "#src/components/generated/metadata.js";
import type { AST } from "svelte/compiler";

const COMPONENT_MODULE = /^winui-svelte(?:\/|$)/u;

// The components of the package that are written by hand, with the element each puts its class on.
const HAND_WRITTEN: ReadonlyMap<string, string> = new Map([["Form", "stack-panel"]]);

/** The WinUI components a file imports from the package, by the lower-case name it uses each under. */
export type PackageComponents = ReadonlyMap<string, string>;

/** Reads the components a file imports from the package. */
export function packageComponentsOf(root: AST.Root) {
  const imported = new Map<string, string>();
  for (const node of root.instance?.content.body ?? []) {
    const isFromPackage = node.type === "ImportDeclaration" && COMPONENT_MODULE.test(String(node.source.value));
    if (!isFromPackage) {
      continue;
    }

    for (const specifier of node.specifiers) {
      const original = specifier.type === "ImportSpecifier" ? specifier.imported : null;
      const isIdentifier = original?.type === "Identifier";
      if (isIdentifier) {
        imported.set(specifier.local.name.toLowerCase(), original.name);
      }
    }
  }

  return imported;
}

/** The WinUI element a component of the package writes (`CheckBox` writes `check-box`), or null for any other component. */
export function packageTagOf({ name, components }: {
  /** The component's name as the markup has it, in lower case. */
  name: string;
  components: PackageComponents;
}) {
  const original = components.get(name);
  const level = original === undefined ? undefined : levels[original];
  return level?.isComponent === true ? level.tag : HAND_WRITTEN.get(original ?? "") ?? null;
}
