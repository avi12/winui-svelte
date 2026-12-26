import { LOCKFILES } from "#src/vite/dev/live/dependencies/install-wait.js";
import path from "node:path";
import { SwapRestartReason } from "#src/vite/dev/swap/state/swap-result.js";

/** What a settled burst of changes asks the shell to do; Vite handles `modules` itself. */
export interface SwapPlan {
  readonly modules: readonly string[];
  readonly assets: readonly string[];
  readonly dotnet: readonly string[];
  /** The `.pri` files, which every reader that opened one reads again. */
  readonly resources: readonly string[];
  readonly restart: readonly SwapRestartReason[];
}

/** Whether a changed file is an image the window may show. */
export function isAssetFile(file: string) {
  return ASSET.test(file);
}

/** Whether a changed file is C# source. */
export function isDotnetSource(file: string) {
  return DOTNET_SOURCE.test(file);
}

// A compiled resource file (`makepri`'s output), which a running thread can open again
function isResourceIndex(file: string) {
  return RESOURCE_INDEX.test(file);
}

/** What the plan needs to know of the server. */
export interface SwapGraph {
  /** The folder of the app's `package.json`. */
  readonly manifestFolder: string;
  isModule(file: string): boolean;
  /** Whether a file named `contract.json` is the package's own host schema, not a file of the app that happens to be named so. */
  isOwnContract(file: string): boolean;
}

const DEPENDENCY_FILES = new Set<string>(["package.json", ...LOCKFILES]);
const ASSET = /\.(?:png|jpe?g|gif|bmp|ico|tiff?|webp|svg)$/iu;
const NATIVE_ADDON = /\.node$/u;
const RESOURCE_INDEX = /\.pri$/iu;
const RESOURCE_SOURCE = /\.resw$/iu;
const XAML_FILE = /\.xaml$/iu;
const DOTNET_SOURCE = /\.cs$/u;
const HOST_SCHEMA_FILE = "contract.json";

function restartReasonOf({ file, graph }: {
  readonly file: string;
  readonly graph: SwapGraph;
}) {
  const isDependency = DEPENDENCY_FILES.has(path.basename(file)) && path.dirname(path.resolve(file)) === graph.manifestFolder;
  if (isDependency) {
    return SwapRestartReason.DEPENDENCY;
  }

  if (NATIVE_ADDON.test(file)) {
    return SwapRestartReason.NATIVE_ADDON;
  }

  if (RESOURCE_SOURCE.test(file)) {
    return SwapRestartReason.RESOURCE_SOURCE;
  }

  // One that code imports (`?raw`) is a module, which the module graph swaps
  const isUntrackedXaml = XAML_FILE.test(file) && !graph.isModule(file);
  if (isUntrackedXaml) {
    return SwapRestartReason.UNTRACKED_XAML;
  }

  const isHostSchema = path.basename(file) === HOST_SCHEMA_FILE && graph.isOwnContract(file);
  return isHostSchema ? SwapRestartReason.HOST_SCHEMA : undefined;
}

/** Sorts a burst of changed files into the actions they need; pure, so it needs no window. */
export function planSwap({ changes, graph }: {
  readonly changes: readonly string[];
  readonly graph: SwapGraph;
}) {
  const modules: string[] = [];
  const assets: string[] = [];
  const dotnet: string[] = [];
  const resources: string[] = [];
  const restart = new Set<SwapRestartReason>();
  for (const file of changes) {
    const reason = restartReasonOf({
       file,
       graph 
    });
    if (reason !== undefined) {
      restart.add(reason);
    }

    if (isAssetFile(file)) {
      assets.push(path.resolve(file));
    }

    if (isDotnetSource(file)) {
      dotnet.push(path.resolve(file));
    }

    if (isResourceIndex(file)) {
      resources.push(path.resolve(file));
    }

    if (graph.isModule(file)) {
      modules.push(file);
    }
  }

  return {
    modules,
    assets,
    dotnet,
    resources,
    restart: [...restart]
  } satisfies SwapPlan;
}
