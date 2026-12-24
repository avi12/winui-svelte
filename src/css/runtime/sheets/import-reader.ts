import type { ImportedFile, ImportReader } from "#src/css/conditions/imports/inline-imports.js";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

// Where the stylesheets an `@import` names are found: beside the one that
// names them, and in the packages the app has.

/** A reader that remembers each file it looked at, so that a change to one is a reason to translate again. */
interface RememberingReader extends ImportReader {
  /** The text of each file asked for, null for one that is not there. */
  readonly reads: ReadonlyMap<string, string | null>;
}

const HERE = "./";

function slashed(file: string) {
  return file.replaceAll("\\", "/");
}

/** The text of a file, or null when there is none. */
function textOf(file: string) {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

// `theme-package/colors.css`, as Node finds it from the importing file.
function inPackage({ specifier, importer }: {
  specifier: string;
  importer: string;
}) {
  try {
    return createRequire(path.resolve(importer)).resolve(specifier);
  } catch {
    return null;
  }
}

// The way from one folder to another, as a `url()` writes it.
function wayTo({ from, to }: {
  from: string;
  to: string;
}) {
  const way = slashed(path.relative(from, to));
  const isBelow = !way.startsWith("..");
  return `${isBelow ? HERE : ""}${way}${way === "" ? "" : "/"}`;
}

/**
 * Reads the stylesheets the one at `filename` imports, relative to the file
 * that names each, then from the packages.
 *
 * @param options - The importing file, and the name its diagnostics give it (its path from the root of the app), which the imported ones are named like.
 */
export function createImportReader({ filename, sheetId }: {
  filename: string;
  sheetId: string;
}) {
  const reads = new Map<string, string | null>();
  const root = slashed(filename).endsWith(`/${sheetId}`) ? filename.slice(0, -sheetId.length) : path.dirname(filename);

  function remembered(file: string) {
    const css = textOf(file);
    reads.set(slashed(file), css);
    return css;
  }

  return {
    file: slashed(path.resolve(filename)),
    reads,
    read({ specifier, importer }) {
      const beside = path.resolve(path.dirname(importer), specifier);
      const own = remembered(beside);
      const file = own === null ? inPackage({
        specifier,
        importer
      }) : beside;
      const css = own ?? (file === null ? null : remembered(file));
      const isFound = file !== null && css !== null;
      return isFound ? {
        id: slashed(path.relative(root, file)),
        file: slashed(file),
        base: wayTo({
          from: path.dirname(filename),
          to: path.dirname(file)
        }),
        css
      } satisfies ImportedFile : null;
    }
  } satisfies RememberingReader;
}

/** Whether every file is as it was read. */
export function isUpToDate(reads: ReadonlyMap<string, string | null>) {
  return [...reads].every(([file, css]) => textOf(file) === css);
}
