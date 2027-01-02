import { describeError, errorOf } from "#src/vite/compile/diagnostics.js";
import { LiveEvent } from "./live/events.ts";
import { moduleTypeOf } from "./live/module-type.ts";
import { fileNow, forgetInstalledPackages, servedFile, withFile } from "./live/moved-dependencies.ts";
import { isPackageBuildFile, packageBuilt } from "./live/package-build.ts";
import { isGoneError } from "./live/revalidate.ts";
import type { RevalidationOptions } from "./live/revalidate.ts";
import { LOG_EVENT } from "./runner.ts";
import { noteFailedImport } from "./swap/missing-imports.ts";
import { parseSwapResult, SWAP_RESULT_EVENT } from "./swap/state/swap-result.ts";
import type { SwapEvent } from "./swap/state/swap-state.ts";
import { SwapEventKind } from "./swap/state/swap-state.ts";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { HotChannel, ResolvedConfig } from "vite";
import { DevEnvironment } from "vite";
import type { FetchFunctionOptions } from "vite/module-runner";

const queryOrHash = /[?#].*$/u;
const FILE_URL_SCHEME = "file:";
const MODULE_NOT_FOUND = "ERR_MODULE_NOT_FOUND";

// A module that is not a file on disk (a component's sheet, `X.svelte-winui-css.js`)
// has its id, a drive path, for its url. Asked for again by that url (a
// revalidation, a hot update), Vite would take the drive letter for a package
// name and look for it in node_modules: it is asked for by id instead.
const DRIVE_PATH = /^[A-Za-z]:[\\/]/u;
const ID_PREFIX = "/@id/";

// A package's subpath as Vite's module graph names it, with the extension of the file it resolved to (`pkg/state.js` for
// `pkg/state`): a server that started again resolves it anew, and `exports` has no such subpath
const NAMED_SUBPATH = /^(?<request>(?:@[^/:]+\/)?[^@./:\\][^:\\]*)\.[cm]?[jt]s$/u;

function asRequest(id: string) {
  return DRIVE_PATH.test(id) ? `${ID_PREFIX}${id}` : id;
}

// An external's url as first handed to Node, which loaded it by that url: the
// same package installed again elsewhere stays the module Node holds.
function stableExternal({ url, importer }: {
  url: string;
  importer: string | undefined;
}) {
  if (!url.startsWith(FILE_URL_SCHEME)) {
    return url;
  }

  const file = fileURLToPath(url);
  const served = servedFile({
    file,
    importer: importer?.replace(queryOrHash, "")
  });
  return served === file ? url : pathToFileURL(served).href;
}

// A window asks again for every module it ever loaded, also one whose file is
// gone since (a component moved to another folder): it keeps what it has.
function isGoneSince({ error, options }: {
  error: unknown;
  options: RevalidationOptions | undefined;
}) {
  return isGoneError(error) && options?.isRevalidation === true;
}

function isNotFound(error: unknown) {
  return error instanceof Error && "code" in error && error.code === MODULE_NOT_FOUND;
}

/** What `moduleEnvironment` takes. */
export interface ModuleEnvironmentOptions {
  name: string;
  config: ResolvedConfig;
  channel: HotChannel;
  /** Whether Node loads the file itself rather than Vite; a kernel that holds the app's own answer is asked, hence a promise. */
  isNative: (file: string) => boolean | Promise<boolean>;
  /** The url of a file Node loads, with its version once it changed. */
  versioned: (url: string) => string;
  /** The window reports each swap's result here; the workers' environment has none. */
  dispatch?: (event: SwapEvent) => void;
  /** Takes how a thread's part of a change ended (`live/dependencies/install-messages.ts`). */
  onInstallResult?: (data: unknown) => void;
}

class ModuleEnvironment extends DevEnvironment {
  private readonly isNative: (file: string) => boolean | Promise<boolean>;

  private readonly versioned: (url: string) => string;

  constructor({ name, config, channel, isNative, versioned, dispatch, onInstallResult }: ModuleEnvironmentOptions) {
    super(name, config, {
      hot: true,
      transport: channel
    });
    this.isNative = isNative;
    this.versioned = versioned;
    this.hot.on(LOG_EVENT, (line: string) => {
      process.stderr.write(`[vite] ${line}\n`);
    });
    this.hot.on(LiveEvent.INSTALL_RESULT, (data: unknown) => {
      onInstallResult?.(data);
    });
    this.hot.on(SWAP_RESULT_EVENT, (data: string) => {
      const result = parseSwapResult(data);
      if (result !== undefined) {
        dispatch?.({
          kind: SwapEventKind.FINISHED,
          result
        });
      }
    });
  }

  // A bare import resolves from its importer's folder, as installed now; a
  // lookup that finds a package gone (a reinstall moved it) is made again
  // without what Vite remembered of the old install.
  private async fetchFromNow({ id, importer, options }: {
    id: string;
    importer: string | undefined;
    options: FetchFunctionOptions | undefined;
  }) {
    const from = importer === undefined ? undefined : withFile({
      id: importer,
      swap: fileNow
    });
    try {
      return await super.fetchModule(asRequest(id), from, options);
    } catch (error) {
      if (!isNotFound(error)) {
        throw error;
      }

      forgetInstalledPackages(this.config);
      return await super.fetchModule(asRequest(id), from, options);
    }
  }

  // Compiles what a module imports while the window still evaluates it. One that fails says so when the window asks for
  // it, and a file Node loads itself is not Vite's to compile.
  override async warmupRequest(url: string) {
    const file = this.moduleGraph.urlToModuleMap.get(url)?.file ?? undefined;
    const isNativeFile = file !== undefined && await this.isNative(file);
    if (isNativeFile) {
      return;
    }

    await packageBuilt();
    await this.transformRequest(url).catch(() => null);
  }

  // What to ask for in place of a url a server before this one gave
  private async requestOf({ url, importer }: {
    url: string;
    importer: string | undefined;
  }) {
    const request = NAMED_SUBPATH.exec(url)?.groups?.["request"];
    if (request === undefined) {
      return url;
    }

    const isKnown = await this.pluginContainer.resolveId(url, importer).catch(() => null) !== null;
    const isNamed = !isKnown && await this.pluginContainer.resolveId(request, importer).catch(() => null) !== null;
    return isNamed ? request : url;
  }

  override async fetchModule(url: string, importer?: string, options?: RevalidationOptions) {
    const id = await this.requestOf({
      url,
      importer
    });
    const resolved = await this.pluginContainer.resolveId(id, importer);
    const file = resolved?.id.replace(queryOrHash, "");
    // Never a file of a package build under way: it may be half written.
    const isPackageFile = file !== undefined && isPackageBuildFile({
      file
    });
    if (isPackageFile) {
      await packageBuilt();
    }

    const isNativeFile = file !== undefined && await this.isNative(file);
    if (isNativeFile) {
      return {
        externalize: this.versioned(pathToFileURL(file).href),
        type: moduleTypeOf(file)
      };
    }

    // Read before the compile: a save made during it is then newer than what this answer says
    const changedAt = resolved === null ? 0 : this.moduleGraph.getModuleById(resolved.id)?.lastHMRTimestamp ?? 0;
    // The runner only learns that a fetch failed; the developer needs the file
    // and line, here on the host's stderr.
    try {
      const fetched = await this.fetchFromNow({
        id,
        importer,
        options
      });
      if (!("externalize" in fetched)) {
        return {
          ...fetched,
          changedAt
        };
      }

      const stable = stableExternal({
        url: fetched.externalize,
        importer
      });
      return {
        ...fetched,
        externalize: this.versioned(stable)
      };
    } catch (error) {
      const isExpected = isGoneSince({
        error,
        options
      });
      if (isExpected) {
        throw error;
      }

      process.stderr.write(`[vite] ${describeError(errorOf(error))}\n`);

      if (importer !== undefined) {
        noteFailedImport({
          environment: this.name,
          importer: importer.replace(queryOrHash, "")
        });
      }

      throw error;
    }
  }
}

/**
 * The environment of one runner's modules on the dev server (the window's, or
 * the workers'): what Vite compiles, what Node loads itself, and dependencies
 * that moved.
 */
export function moduleEnvironment(options: ModuleEnvironmentOptions) {
  // As Vite's own class: the overrides' types cannot be named outside Vite
  const environment: DevEnvironment = new ModuleEnvironment(options);
  return environment;
}
