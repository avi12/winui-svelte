import { createImportReader } from "./import-reader.ts";
import type { ResourceCatalogue } from "./resources.ts";
import { translateStyleSheet } from "#src/css/translate/translate.js";
import { readFileSync } from "node:fs";
import path from "node:path";

const SHARED_IMPORT = /^[ \t]*import\s+(["'])(\.{1,2}\/[^"'\n]+\.css)\1/gmu;

/** A stylesheet a component imports (`import "./theme.css"`), read from disk. */
export interface SharedStylesheet {
  file: string;
  css: string;
}

/**
 * The `.css` files a component imports for their side effect: their rules
 * apply to the whole window, as the sheets of the components do.
 */
export function sharedStylesheetsOf({ source, filename }: {
  source: string;
  filename: string;
}) {
  const folder = path.dirname(filename);
  return [...source.matchAll(SHARED_IMPORT)].flatMap(([, , specifier]) => {
    const file = path.resolve(folder, specifier ?? "");
    try {
      return [{
        file,
        css: readFileSync(file, "utf8")
      }];
    } catch {
      return [];
    }
  });
}

/**
 * What a component's imported stylesheets declare for it: the catalogue its
 * `var()` reads (WinUI's resources plus their custom properties), the names
 * they give its queries and layers, and the files they were read from.
 */
export function withSharedResources({ resources, shared }: {
  resources: ResourceCatalogue;
  shared: readonly SharedStylesheet[];
}) {
  const translated = shared.map(({ file, css }) => {
    const imports = createImportReader({
      filename: file,
      sheetId: file
    });
    return {
      imports,
      translation: translateStyleSheet({
        file,
        css,
        resources,
        imports
      })
    };
  });
  const kinds = new Map(translated.flatMap(({ translation }) => [...translation.declaredKinds]));
  return {
    resources: kinds.size === 0 ? resources : resources.extend(kinds),
    scopes: translated.map(({ translation }) => translation.scope),
    reads: translated.map(({ imports }) => imports.reads)
  };
}
