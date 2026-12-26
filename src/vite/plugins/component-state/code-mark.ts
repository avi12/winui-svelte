import type { ESTree } from "vite";
import { createHash } from "node:crypto";
import { hotComponentIn } from "#src/vite/plugins/component-sites.js";
import { codeLine } from "./marks.ts";

// A component whose file did not change still evaluates again: a package that
// is built once more, a file saved as it was. It carries what tells that it is
// the same one, so the one on screen is left alone (`moving/equal-code.ts`).

const STYLES = /\.(?:css|scss|sass|less|styl)$|[?&]type=style\b/u;
const COMPONENT = /\.svelte$/u;
const INSTALLED = /[\\/]node_modules[\\/]/u;

/** Where an import leads, as Vite resolves it. */
export interface ImportTarget {
  readonly id: string;
  readonly isExternal: boolean;
}

/**
 * Whether what is imported stays the same thing while its code swaps, or says
 * so itself. A module of the app may give the same functions with other code
 * behind them, which a component that ran before shows nothing of.
 *
 * @param target - Where the import leads.
 */
export function isTellingChanges({ id, isExternal }: ImportTarget) {
  return isExternal || STYLES.test(id) || COMPONENT.test(id) || INSTALLED.test(id);
}

function importsIn(program: ESTree.Program) {
  return program.body.filter(node => node.type === "ImportDeclaration");
}

/** What a module imports from. */
export function importedSources(program: ESTree.Program) {
  return importsIn(program).map(({ source }) => source.value);
}

/**
 * The line that gives a compiled component its `ComponentCode`.
 *
 * @param options - The compiled module and its parsed program.
 * @returns The line; undefined for a module that is no hot component, or exports more than one: what holds those goes with the version it is from.
 */
export function componentCodeLine({ code, program }: {
  readonly code: string;
  readonly program: ESTree.Program;
}) {
  const component = hotComponentIn(code);
  const isExportingMore = program.body.some(node => node.type === "ExportNamedDeclaration" || node.type === "ExportAllDeclaration");
  if (component === undefined || isExportingMore) {
    return undefined;
  }

  return codeLine({
    component,
    hash: createHash("sha256").update(code).digest("hex"),
    imports: importsIn(program).flatMap(({ specifiers }) => specifiers.map(({ local }) => local.name))
  });
}
