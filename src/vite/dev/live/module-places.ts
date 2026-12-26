import type { InstallStart } from "./dependencies/install-messages.ts";
import { isBindingClass } from "./dependencies/package-bindings.ts";
import { installedRootOf } from "./dependencies/package-identity.ts";
import { existsSync } from "node:fs";
import path from "node:path";

/**
 * Which copy of a file a thread's Node loads once its package was installed
 * elsewhere. A class of the bindings stays the one the thread holds: live
 * objects are instances of it, so a second copy would tell them apart from new
 * ones. The projection stays the first copy too, since the bindings take only
 * values it made. A file the thread asks for late, from a folder that is gone,
 * is read from where the package is now.
 */
const PROJECTION = path.join("@microsoft", "dynwinrt");

function insideOf({ file, folder }: {
  file: string;
  folder: string;
}) {
  const relative = path.relative(folder, file);
  const isInside = relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
  return isInside ? relative : undefined;
}

/** What a thread knows of where its modules are; `loadedFiles` gives those Node holds by their path. */
export function createModulePlaces(loadedFiles: () => readonly string[]) {
  let moves: InstallStart["moves"] = [];
  let projectionRoot: string | undefined;
  // The classes this thread asked for, which Node still holds once their folder is gone
  const held = new Set<string>();

  function firstProjection(root: string) {
    projectionRoot ??= loadedFiles().map(installedRootOf).find(loaded => loaded?.endsWith(PROJECTION) === true) ?? root;
    return projectionRoot;
  }

  function firstClass(file: string) {
    for (const { from, to } of moves) {
      const inside = insideOf({
        file,
        folder: to
      });
      const first = inside === undefined ? undefined : path.join(from, inside);
      const isThere = first !== undefined && (held.has(first) || existsSync(first));
      if (isThere) {
        return first;
      }
    }

    return file;
  }

  return {
    /** Takes where the packages are now, from the server. */
    follow(next: InstallStart["moves"]) {
      moves = next;
    },
    /** The file to load for `file`, as Node resolved it. */
    copyOf(file: string) {
      if (isBindingClass(file)) {
        const first = firstClass(file);
        held.add(first);
        return first;
      }

      const root = installedRootOf(file);
      if (root?.endsWith(PROJECTION) !== true) {
        return file;
      }

      const first = path.join(firstProjection(root), path.relative(root, file));
      return existsSync(first) ? first : file;
    },
    /** Where a file that is gone is now; undefined when no package that moved has it. */
    placeNow(file: string) {
      for (const { from, to } of moves) {
        const inside = insideOf({
          file,
          folder: from
        });
        const now = inside === undefined ? undefined : path.join(to, inside);
        if (now !== undefined && existsSync(now)) {
          return now;
        }
      }

      return undefined;
    }
  };
}
