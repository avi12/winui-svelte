import { rewriteClosures } from "./closures/index.ts";
import { lowerPrivateMembers } from "./private-members.ts";
import { codeFolders, packageFolders } from "./package-folders.ts";
import { ownTimerCalls } from "./timer-calls.ts";
import { rewriteForHotSwap } from "./transform.ts";
import path from "node:path";
import type { ESTree, Plugin } from "vite";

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
const OWNED_TIMERS_FILE = path.join(import.meta.dirname, `owned-timers${path.extname(import.meta.filename)}`);
const CLOSURES_RUNTIME_FILE = path.join(import.meta.dirname, "closures", `runtime${path.extname(import.meta.filename)}`);

function isInside({ file, folder }: {
  file: string;
  folder: string;
}) {
  const relative = path.relative(folder, file);
  return !relative.startsWith("..") && !path.isAbsolute(relative);
}

// What runs in the dev server and its module runner, not in the app's window.
const DEV_TOOLING_FOLDERS = new Set(["vite", "dev"]);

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

  // The package's own code is none of the app's wherever the package sits: also in a folder a thread runs it from that is not this copy's
  const isOfPackage = codeFolders().some(folder => isInside({
    file,
    folder
  }));
  const isAppCode = !id.includes(NODE_MODULES_SEGMENT) && !isOfPackage;
  return isAppCode ? ModuleKind.APP : undefined;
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

// A pass of its own over the modules of the app and of the package
function rewritingPlugin({ environment, suffix, rewrite }: {
  environment: string;
  suffix: string;
  rewrite: (options: {
    code: string;
    id: string;
    isPackage: boolean;
    parse: (code: string) => ESTree.Program;
  }) => ReturnType<typeof rewriteClosures>;
}) {
  const plugin: Plugin = {
    name: `${HOT_SWAP_PLUGIN_NAME}-${suffix}`,
    apply: SERVE_COMMAND,
    enforce: LATE,
    applyToEnvironment: candidate => candidate.name === environment,
    transform(code, id) {
      const kind = moduleKindOf(id);
      if (kind === undefined) {
        return null;
      }

      return rewrite({
        code,
        id,
        isPackage: kind === ModuleKind.PACKAGE,
        parse: source => this.parse(source)
      });
    }
  };
  return plugin;
}

// After the private members and the timers, before the swap's rewrite: the functions
// inside functions become forwarders to bodies the module registers, so a
// swap gives the closures already made new code.
function closuresPlugin(environment: string) {
  const runtimeImport = CLOSURES_RUNTIME_FILE.replaceAll(path.sep, "/");
  return rewritingPlugin({
    environment,
    suffix: "closures",
    rewrite: ({ code, id, parse }) => rewriteClosures({
      code,
      program: parse(code),
      id,
      runtimeImport
    })
  });
}

// Before the closures, which move a timer's call out of the promise it is for.
// The app's modules only: the package's do nothing as they evaluate, so each
// timer of theirs was started for the app, which may outlive the module.
function timersPlugin(environment: string) {
  const runtimeImport = OWNED_TIMERS_FILE.replaceAll(path.sep, "/");
  return rewritingPlugin({
    environment,
    suffix: "timers",
    rewrite: ({ code, id, isPackage, parse }) => isPackage ? null : ownTimerCalls({
      code,
      parse,
      id,
      runtimeImport
    })
  });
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
  return [privateMembersPlugin(environment), timersPlugin(environment), closuresPlugin(environment), plugin];
}
