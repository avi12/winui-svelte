import path from "node:path";
import type { Plugin } from "vite";
import { normalizePath } from "vite";

/** The files a tray build read, as far as it got. */
export interface TrayBuildFiles {
  /** Whether the build went well; one that failed read only some of its files. */
  readonly isBuilt: boolean;
  /** The entrypoint, the modules it reaches and its icons, as absolute paths. */
  readonly files: readonly string[];
  /** The imports no file was found for, as they are written. */
  readonly missing: readonly string[];
}

const QUERY = /\?.*$/u;

function isModuleFile(id: string) {
  return !id.startsWith("\0") && path.isAbsolute(id);
}

/**
 * Collects what a tray build reads while it reads it: a build that fails has
 * no output to ask, and its output leaves out a module that was only passed
 * through.
 *
 * @returns The plugin that watches the build, `add` for a file that is no module, and the files so far.
 */
export function trayFileRecorder() {
  const files = new Set<string>();
  const missing = new Set<string>();
  function add(file: string) {
    files.add(normalizePath(file.replace(QUERY, "")));
  }

  const plugin: Plugin = {
    name: "winui-svelte:tray-files",
    enforce: "pre",
    async resolveId(source, importer, options) {
      const resolved = await this.resolve(source, importer, {
        ...options,
        skipSelf: true
      });
      if (resolved === null) {
        missing.add(source);
      }

      return resolved;
    },
    load(id) {
      if (isModuleFile(id)) {
        add(id);
      }
    }
  };
  return {
    plugin,
    add,
    read: () => ({
      files: [...files],
      missing: [...missing]
    })
  };
}
