import { rewriteClosures } from "./closures/index.ts";
import { lowerPrivateMembers } from "./private-members.ts";
import { rewriteForHotSwap } from "./transform.ts";
import path from "node:path";
import type { Plugin } from "vite";

/**
 * The dev server's hot swap for plain modules: every JavaScript or TypeScript
 * module of the app, `.svelte.ts` rune modules included (not a Svelte
 * component, which Svelte's own HMR swaps, and not a dependency) is rewritten by `transform.ts` to take its updates in
 * place, so a saved file never needs the window restarted. Serve only, and
 * only in the window's module environment.
 */
const HOT_SWAP_PLUGIN_NAME = "winui-svelte:hot-swap";

// After TypeScript is stripped and before Vite's import analysis, which
// reads the `import.meta.hot.accept()` the rewrite adds.
const LATE = "post";
const SERVE_COMMAND = "serve";
const scriptModule = /\.[cm]?[jt]sx?$/u;
const NODE_MODULES_SEGMENT = "/node_modules/";
const VIRTUAL_PREFIX = "\0";
const QUERY_MARK = "?";
const PRIVATE_MARK = "#";
// The runtime module sits beside this file, compiled to .js in dist.
const RUNTIME_FILE = path.join(import.meta.dirname, `runtime${path.extname(import.meta.filename)}`);
// The package's own code (src from source, dist once built): its modules are
// not the app's, and the runtime must not rewrite itself.
const CLOSURES_RUNTIME_FILE = path.join(import.meta.dirname, "closures", `runtime${path.extname(import.meta.filename)}`);
const PACKAGE_CODE_FOLDER = path.join(import.meta.dirname, "..", "..");

function isInside({ file, folder }: {
  file: string;
  folder: string;
}) {
  const relative = path.relative(folder, file);
  return !relative.startsWith("..") && !path.isAbsolute(relative);
}

/**
 * Folders of the package's own code whose modules swap while keeping their
 * state (`isPackage` in `transform.ts`): the package's built code once it is
 * installed or linked into an app (its source swaps nothing), and the folders
 * named by this variable, separated as `PATH` is.
 */
export const PACKAGE_FOLDERS_VARIABLE = "WINUI_SVELTE_PACKAGE_CODE";
// What runs in the dev server and its module runner, not in the app's window.
const DEV_TOOLING_FOLDERS = new Set(["vite", "dev"]);
const BUILT_EXTENSION = ".js";

/** The folders of the package's own code (see `PACKAGE_FOLDERS_VARIABLE`). */
export function packageFolders() {
  const named = (process.env[PACKAGE_FOLDERS_VARIABLE] ?? "").split(path.delimiter).filter(folder => folder !== "");
  const isBuilt = path.extname(import.meta.filename) === BUILT_EXTENSION;
  return isBuilt ? [PACKAGE_CODE_FOLDER, ...named] : named;
}

function isPackageModule(file: string) {
  return packageFolders().some(folder => {
    const relative = path.relative(folder, file);
    const [first = ""] = relative.split(path.sep);
    return isInside({
      file,
      folder
    }) && !DEV_TOOLING_FOLDERS.has(first);
  });
}

const ModuleKind = {
  APP: "app",
  PACKAGE: "package"
} as const;

function moduleKindOf(id: string) {
  const isSpecial = id.startsWith(VIRTUAL_PREFIX) || id.includes(QUERY_MARK);
  const isScript = scriptModule.test(id);
  const isIgnored = isSpecial || !isScript;
  if (isIgnored) {
    return undefined;
  }

  const file = path.resolve(id);
  if (isPackageModule(file)) {
    return ModuleKind.PACKAGE;
  }

  const isAppCode = !id.includes(NODE_MODULES_SEGMENT) && !isInside({
    file,
    folder: PACKAGE_CODE_FOLDER
  });
  return isAppCode ? ModuleKind.APP : undefined;
}

function isSwappable(id: string) {
  return moduleKindOf(id) === ModuleKind.APP;
}

// A pass of its own, before the swap's rewrite, so that Vite chains the two
// source maps.
function privateMembersPlugin(environment: string) {
  const plugin: Plugin = {
    name: `${HOT_SWAP_PLUGIN_NAME}-private-members`,
    apply: SERVE_COMMAND,
    enforce: LATE,
    applyToEnvironment: candidate => candidate.name === environment,
    transform(code, id) {
      const isCandidate = moduleKindOf(id) !== undefined && code.includes(PRIVATE_MARK);
      if (!isCandidate) {
        return null;
      }

      return lowerPrivateMembers({
        code,
        program: this.parse(code),
        id
      });
    }
  };
  return plugin;
}

// A pass of its own after the private members and before the swap's rewrite:
// the functions inside functions become forwarders to bodies the module
// registers, so a swap gives the closures already made new code.
function closuresPlugin(environment: string) {
  const runtimeImport = CLOSURES_RUNTIME_FILE.replaceAll(path.sep, "/");
  const plugin: Plugin = {
    name: `${HOT_SWAP_PLUGIN_NAME}-closures`,
    apply: SERVE_COMMAND,
    enforce: LATE,
    applyToEnvironment: candidate => candidate.name === environment,
    transform(code, id) {
      if (!isSwappable(id)) {
        return null;
      }

      return rewriteClosures({
        code,
        program: this.parse(code),
        id,
        runtimeImport
      });
    }
  };
  return plugin;
}

/** The hot swap plugins for the module environment named `environment`. */
export function hotSwap(environment: string) {
  const runtimeImport = RUNTIME_FILE.replaceAll(path.sep, "/");
  const plugin: Plugin = {
    name: HOT_SWAP_PLUGIN_NAME,
    apply: SERVE_COMMAND,
    enforce: LATE,
    applyToEnvironment: candidate => candidate.name === environment,
    transform(code, id) {
      const kind = moduleKindOf(id);
      if (kind === undefined) {
        return null;
      }

      return rewriteForHotSwap({
        code,
        program: this.parse(code),
        id,
        runtimeImport,
        isPackage: kind === ModuleKind.PACKAGE
      });
    }
  };
  return [privateMembersPlugin(environment), closuresPlugin(environment), plugin];
}
