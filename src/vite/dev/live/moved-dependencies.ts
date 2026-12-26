import { nameApp } from "./dependencies/package-registry.ts";
import {
  externalFile,
  fileNow,
  forgetDisk,
  isGone,
  servedId,
  supersessions
} from "./dependencies/served-packages.ts";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { z } from "zod";

/**
 * Dependencies installed again while the dev server runs (`bun install`
 * after `pnpm install`, a linked checkout replaced by the published package,
 * another version): the files move, but the window still holds the modules
 * it loaded by their first ids, and Node holds the externals it loaded by
 * their first urls. A second id for one of a dependency's files would be a
 * second copy with state of its own. The server keeps answering by the first
 * ids, reading each file from where it is now (`served-packages.ts`).
 */
const queryOrHash = /[?#].*$/u;
const SOURCE_MAP_COMMENT = /\/\/# sourceMappingURL=(?!data:)([^\s'"`]+)[ \t]*$/mu;
// A url the server gave out, which names its package's file by itself, whoever imports it
const EXPLICIT_FILE = /^(?:\/|[A-Za-z]:[\\/])/u;

export { fileNow } from "./dependencies/served-packages.ts";

/** The file to name to Node for `file`, an external as resolved now (`externalFile`). */
export function servedFile({ file }: {
  file: string;
  importer: string | undefined;
}) {
  return externalFile(file);
}

/** `id` with its file swapped by `swap`, its query kept. */
export function withFile({ id, swap }: {
  id: string;
  swap: (file: string) => string;
}) {
  const file = id.replace(queryOrHash, "");
  const swapped = swap(file);
  return swapped === file ? id : `${swapped.replaceAll("\\", "/")}${id.slice(file.length)}`;
}

const packageCacheSchema = z.object({
  packageCache: z.instanceof(Map)
});

/**
 * Drops what is remembered of installed packages, which a reinstall left
 * pointing at folders that are gone: which were there a moment ago, and
 * Vite's own (where `svelte` is from a folder), not in its public types.
 */
export function forgetInstalledPackages(config: object) {
  forgetDisk();
  const parsed = packageCacheSchema.safeParse(config);
  if (parsed.success) {
    parsed.data.packageCache.clear();
  }
}

// As Vite reads a file itself: the map beside it taken in, and its comment left blank. A module read both ways is then the
// same code, and an install swaps only the modules it changed.
function readWithMap(file: string) {
  const text = readFileSync(file, "utf8");
  const [comment = "", name = ""] = SOURCE_MAP_COMMENT.exec(text) ?? [];
  const mapFile = path.join(path.dirname(file), name);
  const hasMap = name !== "" && existsSync(mapFile);
  return hasMap ? {
    code: text.replace(SOURCE_MAP_COMMENT, " ".repeat(comment.length)),
    map: readFileSync(mapFile, "utf8")
  } : text;
}

/**
 * Resolves from where an importer is now and answers by the ids first
 * served; loads a file whose package is elsewhere since from where it is now.
 */
export function movedDependenciesPlugin() {
  return {
    name: "winui-svelte:moved-dependencies",
    enforce: "pre",
    // A changed dependency restarts the server: every package that moved is known before the first module is answered
    configureServer({ config }) {
      nameApp(config.root);
      forgetDisk();
      for (const { name, version, now } of supersessions()) {
        config.logger.warn(`${name} (${version} at first) was installed again: its modules are read from ${now}`);
      }
    },
    async resolveId(source, importer, options) {
      const resolve = () => this.resolve(
        source, importer === undefined ? undefined : withFile({
          id: importer,
          swap: fileNow
        }), {
          ...options,
          skipSelf: true
        }
      );
      let resolved = await resolve();
      const isStale = resolved !== null && isGone({
        id: resolved.id.replace(queryOrHash, ""),
        isBrief: true
      });
      if (resolved === null || isStale) {
        forgetInstalledPackages(this.environment.config);
        resolved = await resolve() ?? resolved;
      }

      if (resolved === null || resolved.external === true) {
        return resolved;
      }

      const isNamed = importer !== undefined && !EXPLICIT_FILE.test(source);
      return {
        ...resolved,
        id: withFile({
          id: resolved.id,
          swap: file => servedId({
            file,
            importer: isNamed ? importer.replace(queryOrHash, "") : undefined
          })
        })
      };
    },
    load(id) {
      const file = id.replace(queryOrHash, "");
      const isMissing = isGone({
        id: file,
        isBrief: false
      });
      if (isMissing) {
        forgetDisk();
      }

      const now = fileNow(file);
      // A component's sheet is read by the plugin that makes it
      const isRead = now !== file && existsSync(now);
      if (!isRead) {
        return null;
      }

      // Vite watches the file an id names, and this one is elsewhere (a linked checkout)
      this.addWatchFile(now);
      return readWithMap(now);
    }
  } satisfies Plugin;
}
