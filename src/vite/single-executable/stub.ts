import type { HostMode } from "./options.ts";

/**
 * The module beside the executable that its embedded script imports the app
 * with: an embedded script's own `import()` reaches Node's built-in modules only.
 */
export const IMPORTER_FILE = "import-entry.cjs";

/** The text of `IMPORTER_FILE`. */
export const IMPORTER_SOURCE = "module.exports = url => import(url);\n";

/** The file `buildApp` writes for an entry. */
export function entryFile(entry: string) {
  return `${entry}.js`;
}

/**
 * The script embedded in the executable. It imports one of the built files
 * from the executable's own folder, whatever the current folder is: the file
 * the first argument names (how the package starts another entry of the app,
 * `process.execPath <file>`), else the host mode the first argument matches,
 * else the app's entry. Nothing else is loaded before that choice.
 *
 * @param options - `entry`: the app's entry; `hostModes`: the others by argument; `entryFiles`: the built files.
 * @returns CommonJS source, the only format Node 24 embeds.
 */
export function stubSource({ entry, hostModes, entryFiles }: {
  readonly entry: string;
  readonly hostModes: readonly HostMode[];
  readonly entryFiles: readonly string[];
}) {
  const modes = hostModes.map(mode => ({
    prefix: mode.argumentPrefix,
    file: entryFile(mode.entry)
  }));
  return `"use strict";
const { realpathSync } = require("node:fs");
const { createRequire } = require("node:module");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const executable = realpathSync(process.execPath);
const folder = path.dirname(executable);
const argument = process.argv[2] ?? "";
const requested = path.resolve(folder, argument).toLowerCase();
const named = ${JSON.stringify(entryFiles)}
  .map(name => path.join(folder, name))
  .find(file => file.toLowerCase() === requested);
if (named !== undefined) {
  process.argv.splice(1, 2, named);
}
const mode = ${JSON.stringify(modes)}.find(({ prefix }) => argument.startsWith(prefix));
const file = named ?? path.join(folder, mode?.file ?? ${JSON.stringify(entryFile(entry))});
createRequire(executable)(${JSON.stringify(`./${IMPORTER_FILE}`)})(pathToFileURL(file).href);
`;
}
