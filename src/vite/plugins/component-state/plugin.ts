import { loadConfig } from "#src/config/load-config.js";
import { isInsideFolder, PACKAGE_CODE_FOLDER, packageFolders } from "#src/vite/hot-swap/package-folders.js";
import { componentCodeLine, importedSources, isTellingChanges } from "./code-mark.ts";
import type { ImportTarget } from "./code-mark.ts";
import { rewriteStates } from "./rewrite.ts";
import { isBuildingRunner } from "./runner-build.ts";
import { withoutFollower } from "./without-follower.ts";
import path from "node:path";
import type { Plugin, ResolvedConfig } from "vite";

const SERVE_COMMAND = "serve";
const COMPONENT_PATTERN = /\.svelte$/u;
const STATEFUL_PATTERN = /\.svelte(?:\.[jt]s)?$/u;
// The swap the runtime and compiled components import, compiled to .js in dist; read by absolute path, as the hot swap's runtime is.
const SWAP_FOLDER = path.join(import.meta.dirname, "..", "..", "..", "dev", "component-swap");

function swapFile(name: string) {
  return path.join(SWAP_FOLDER, `${name}${path.extname(import.meta.filename)}`).replaceAll(path.sep, "/");
}

// The package's own components make their state from what they are given (a
// list row from its item), so theirs starts over with each mount.
function isPackageFile(file: string) {
  return [PACKAGE_CODE_FOLDER, ...packageFolders()].some(folder => isInsideFolder({
    file,
    folder
  }));
}

/**
 * Whether saved components keep their `$state`: under a dev server, unless
 * the app's `winui.config.ts` says `dev.componentState: false`, and never in
 * the serve run of a runner format build (`isBuildingRunner`), whose output an
 * installed app ships. The config is read once, when the first file asks.
 *
 * An effect that guards on a kept flag is cleaned up on a save but not set up
 * again, as the flag is kept. A `$state` a class field or a helper makes is
 * kept only when the count of states for its label is equal and its
 * initialiser reads no parameter; otherwise it starts over and the swap report
 * says so.
 *
 * A mutation of a deep proxy (`items.length = 0`) in a teardown, whether an
 * `onDestroy` or an effect's cleanup, cannot be told from one a timer makes,
 * so it stays: the kept array is emptied by the old version's cleanup. A
 * primitive or a reassigned variable a teardown writes is put back.
 */
export function keptStateSettings() {
  let root: string | undefined;
  let isBundling = false;
  let settings: ReturnType<typeof readConfig> | undefined;

  async function readConfig(folder: string) {
    const { dev } = await loadConfig(folder);
    return {
      isKeeping: dev?.componentState !== false,
      isMoving: dev?.componentMoves !== false
    };
  }

  async function read() {
    if (root === undefined) {
      return undefined;
    }

    settings ??= readConfig(root);
    return await settings;
  }

  async function isKeeping() {
    const { isKeeping: isOn = false } = await read() ?? {};
    return isOn;
  }

  return {
    /** Takes the settings of the Vite run. */
    configure({ command, isProduction, root: folder }: Pick<ResolvedConfig, "command" | "isProduction" | "root">) {
      isBundling = command !== SERVE_COMMAND;
      const isDevelopment = !isBundling && !isProduction && !isBuildingRunner();
      root = isDevelopment ? folder : undefined;
      settings = undefined;
    },
    /** Whether the state made in a file is kept. */
    async isKeptIn(file: string) {
      return !isPackageFile(path.resolve(file)) && await isKeeping();
    },
    isKeeping,
    /**
     * Whether this Vite run bundles an app. A runner format build does not
     * count: a dev run takes its threads over by their modules being the same.
     */
    isBundling: () => isBundling,
    /** How Svelte's runtime imports the component swap; undefined when no state is kept. */
    async swapModule() {
      const { isKeeping: isOn = false, isMoving = false } = await read() ?? {};
      return isOn ? swapFile(isMoving ? "index" : "state-only") : undefined;
    }
  };
}

/**
 * The pass over compiled components and runes modules that makes their
 * `$state`s ones a hot update carries over, and has each component say
 * whether it is the one on screen. A build takes out of the package what
 * would follow a component through its versions.
 */
export function componentStatePlugin(settings: ReturnType<typeof keptStateSettings>) {
  const plugin: Plugin = {
    name: "winui-svelte:component-state",
    // After the hot swap's plugins, whose closures must be the app's own
    enforce: "post",
    async transform(code, id) {
      if (settings.isBundling()) {
        const shipped = withoutFollower(code);
        return shipped === null ? null : {
          code: shipped,
          map: null
        };
      }

      const isStateful = STATEFUL_PATTERN.test(id) && await settings.isKeeping();
      if (!isStateful) {
        return null;
      }

      const program = this.parse(code);
      const isComponent = COMPONENT_PATTERN.test(id);
      const isPackaged = isPackageFile(path.resolve(id));
      const rewritten = isPackaged ? null : rewriteStates({
        code,
        program,
        id,
        runtimeImport: swapFile("keep"),
        isComponent
      });

      const targets = isComponent && !isPackaged ? await Promise.all(
                                                           importedSources(program).map(async source => {
        const resolved = await this.resolve(source, id);
        return {
          id: resolved?.id ?? source,
          isExternal: resolved?.external !== undefined && resolved.external !== false
        } satisfies ImportTarget;
      })
                                                         ) : [];
      const isMarked = isComponent && targets.every(target => isTellingChanges(target) || isPackageFile(target.id));
      const line = isMarked ? componentCodeLine({
        code,
        program
      }) : undefined;
      if (line === undefined) {
        return rewritten;
      }

      return {
        code: (rewritten?.code ?? code) + line,
        map: rewritten?.map ?? null
      };
    }
  };
  return plugin;
}
