import { isPackageBuildFile } from "#src/vite/dev/live/package-build.js";
import { importedFiles } from "#src/vite/dev/compiler/fresh-import.js";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Knows which files of the package this server generation runs, and whether a
 * finished build of the package changed one of them. A changed one means the
 * generation runs old code (the compiler, the swap planner, the relay), and a
 * new generation, whose thread loads it all anew, is the way to take it.
 */
const FILE_SCHEME = "file:";

// Vite names a file with forward slashes, Node with backslashes, and Windows ignores the case
function keyOf(file: string) {
  return path.resolve(file).toLowerCase();
}

function digest(source: string | NodeJS.ArrayBufferView | ArrayBuffer | SharedArrayBuffer) {
  const bytes = source instanceof ArrayBuffer || source instanceof SharedArrayBuffer ? new Uint8Array(source) : source;
  return createHash("sha1").update(bytes).digest("hex");
}

/**
 * Starts recording the package files this thread loads, by what they held.
 * Node's module hooks see every file as it loads; without them (Bun) the
 * files the generation's entry imports by a relative path stand for them.
 *
 * @param entry - The module the generation starts from.
 * @param folders - The folders of the package's built files; the hot swap's own list by default.
 */
export function watchOwnFiles({ entry, folders }: {
  readonly entry: string;
  readonly folders?: () => readonly string[];
}) {
  const loaded = new Map<string, string>();
  const paths = new Map<string, string>();
  function record({ file, source }: {
    readonly file: string;
    readonly source: string | NodeJS.ArrayBufferView | ArrayBuffer | SharedArrayBuffer;
  }) {
    const isPackageFile = isPackageBuildFile({
      file,
      ...folders !== undefined && {
         folders 
      }
    });
    const isNew = isPackageFile && !loaded.has(keyOf(file));
    if (isNew) {
      loaded.set(keyOf(file), digest(source));
      paths.set(keyOf(file), file);
    }
  }

  if (typeof nodeModule.registerHooks === "function") {
    nodeModule.registerHooks({
      load(url, context, nextLoad) {
        const result = nextLoad(url, context);
        const { source } = result;
        const isFile = url.startsWith(FILE_SCHEME) && source !== undefined && source !== null;
        if (isFile) {
          record({
            file: fileURLToPath(url),
            source
          });
        }

        return result;
      }
    });
  } else {
    for (const file of importedFiles(entry)) {
      record({
        file,
        source: readFileSync(file)
      });
    }
  }

  return {
    /** Whether any of `files` is a package file this thread loaded, and now holds other code than it was loaded with. */
    hasChanged(files: readonly string[]) {
      return files.some(file => {
        const before = loaded.get(keyOf(file));
        if (before === undefined) {
          return false;
        }

        try {
          return digest(readFileSync(file)) !== before;
        } catch {
          return true;
        }
      });
    },
    /** The package files loaded so far, by the name Node gave them: the server's watcher must see them be rebuilt. */
    files: () => [...paths.values()]
  };
}
