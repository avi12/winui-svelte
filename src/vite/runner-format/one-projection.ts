import { isBun } from "#src/runtime/runtime-engine.js";
import { existsSync } from "node:fs";
import * as nodeModule from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * One copy of the WinRT projection in a thread of an installed app. A dev run
 * serves files the build did not ship (the bindings of a newer version of this
 * package lie in another folder), and Node would give those the projection of
 * the checkout, while the rest of the thread has the one beside the bundle: an
 * object made by one is no `DynWinRtValue` to the other.
 */
const PROJECTION = "@microsoft/dynwinrt";
const PROJECTION_FOLDER = `${path.sep}${path.join("node_modules", PROJECTION)}${path.sep}`;
const FILE_SCHEME = "file:";
const RESOLVE_FILENAME = "_resolveFilename";

// Node's own answer, from wherever above the bundle the copy is, and spelt as the bundle's import of it: a module is known by its path
function shippedFolder(folder: string) {
  try {
    return path.dirname(nodeModule.createRequire(path.join(folder, "bundle.js")).resolve(`${PROJECTION}/package.json`));
  } catch {
    return undefined;
  }
}

/**
 * Makes every later import and `require` of the projection in this thread load
 * the file `pinnedTo` names for it, whichever file asks: `module.registerHooks`
 * under Node, and `Module._resolveFilename` under Bun, which only a `require`
 * goes through: an `import` there loads the entry file of the copy beside its
 * importer, and that file requires the classes and the addon of the one to load.
 *
 * @param pinnedTo - Gives, for a file of a copy of the projection, the file of the one to load; undefined leaves it.
 */
function pinProjection(pinnedTo: (file: string) => string | undefined) {
  if (isBun()) {
    pinResolvedFilename(pinnedTo);
    return;
  }

  nodeModule.registerHooks?.({
    resolve(specifier, context, nextResolve) {
      const resolved = nextResolve(specifier, context);
      const file = resolved.url.startsWith(FILE_SCHEME) ? fileURLToPath(resolved.url) : undefined;
      const pinned = file === undefined ? undefined : pinnedTo(file);
      return pinned === undefined ? resolved : {
        ...resolved,
        url: pathToFileURL(pinned).href
      };
    }
  });
}

// Not a documented API, so the test under Bun is the guard. Bun has it as an accessor, whose setter is
// what a `require` reads: it is read and assigned, never looked up or defined as a data property
function pinResolvedFilename(pinnedTo: (file: string) => string | undefined) {
  const resolveFilename: unknown = Object(nodeModule.Module)[RESOLVE_FILENAME];
  if (typeof resolveFilename !== "function") {
    return;
  }

  Object.assign(nodeModule.Module, {
    [RESOLVE_FILENAME](this: unknown, ...given: unknown[]) {
      const resolved: unknown = resolveFilename.apply(this, given);
      return typeof resolved === "string" ? pinnedTo(resolved) ?? resolved : resolved;
    }
  });
}

/**
 * Makes every later import and `require` of the projection in this thread load
 * the copy the build wrote beside its bundle, whichever file asks.
 *
 * @param folder - The folder of the bundle.
 */
export function keepShippedProjection(folder: string) {
  const shipped = shippedFolder(folder);
  if (shipped === undefined) {
    return;
  }

  pinProjection(file => {
    const start = file.lastIndexOf(PROJECTION_FOLDER);
    const copy = start === -1 ? undefined : path.join(shipped, file.slice(start + PROJECTION_FOLDER.length));
    return copy !== undefined && existsSync(copy) ? copy : undefined;
  });
}
