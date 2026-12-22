import { buildTray } from "./entrypoints/tray/build-tray.ts";
import { discoverEntrypoints, Entrypoint, ENTRYPOINTS_FOLDER } from "./entrypoints/discover.ts";
import { ADDON_MODULE, NATIVE_MODULE } from "./plugins/externals.ts";
import { windowConfig, winuiSvelte } from "./plugins/plugin.ts";
import { writeRuntimeKit } from "./runtime/runtime-kit.ts";
import { writeSelfContainedRuntime } from "./runtime/self-contained/write.ts";
import type { SelfContainedOptions } from "./runtime/self-contained/write.ts";
import type { ExecutableOptions } from "./single-executable/options.ts";
import { ThreadFormat } from "./runner-format/thread-format.ts";
import type { DevThreadsConfig } from "#src/config/define-config.js";
import path from "node:path";
import type { InlineConfig } from "vite";
import { build, mergeConfig } from "vite";

export type { SelfContainedOptions } from "./runtime/self-contained/write.ts";
export type { ExecutableOptions, HostMode } from "./single-executable/options.ts";

/** What `buildApp` needs to know about the app. */
export interface BuildAppOptions {
  /** The app's folder: entries and the output are paths from here. */
  root: string;
  /**
   * The modules to build, by the name of the file each becomes: the host's
   * `main` and the UI thread's worker file are two entries
   * (`{ main: "main.ts", window: "window.ts" }` writes `main.js` and
   * `window.js` next to each other, so `new Worker("window.js")` finds it).
   * Left out, or in addition, the files of `entrypoints/` (`main.ts`,
   * `window.ts`, `tray.ts`) are entries by their names; a name given here
   * wins. The `tray` entry is built apart, into the small bundle of the tray
   * process (see `buildTray`), and the other entries never import it.
   */
  entries?: Record<string, string>;
  /** Where the files are written; emptied first. Each entry is one self-contained file. */
  outDirectory: string;
  /** Whether to minify. Off by default: the Win2D overloads read parameter names, which a minifier renames. */
  isMinified?: boolean;
  /**
   * Ships the Windows App SDK with the app, so the machine needs none
   * installed: the output holds the runtime and a copy of `node.exe` that
   * declares it. Start the app with that copy (`app.exe main.js`).
   */
  selfContained?: SelfContainedOptions;
  /**
   * Also writes the app's own executable: a copy of a `node.exe` that runs the
   * built files beside it, started with no arguments and no console window.
   * With `selfContained` it is that executable, under this `fileName`.
   */
  executable?: ExecutableOptions;
  /** Vite settings merged over these, for an `alias` or another plugin. */
  config?: InlineConfig;
  /**
   * The app's id (`manifest.id` of winui.config.ts), written into the bundles,
   * so that the app finds the dev run a dev server published for it when the
   * OS starts it (`findDevRun`); `winui build` passes it.
   */
  appId?: string | undefined;
  /**
   * How the threads `loadThreadModule` loads are shipped. `"bundle"` (the
   * default) leaves them in their entry's bundle, which a dev run cannot swap.
   * `"runner"` also writes them in `runner/` as the dev server serves them
   * (compiled for development, through the hot swap, keyed by source path),
   * with a copy of each module they import from a package in
   * `runner/externals`; the thread runs through a module runner fed from these
   * files, and a dev run that starts later takes it over and swaps the modules
   * whose source changed, keeping the window and its state. For builds meant
   * to be attached to on the machine that has the source.
   */
  threadFormat?: ThreadFormat;
  /** The threads of a runner-format build: `dev.threads` of winui.config.ts, which `winui build` passes. */
  threads?: DevThreadsConfig | undefined;
}

// One build per entry, each a single file: the host's main thread and the UI
// thread's worker are separate JavaScript realms and cannot share a module, and
// a chunk both shared would import the host's entry, which would run it again
// inside the worker.
const BACKGROUND_ID = "\0winui-background";

// A built `main.js` has no `winui dev` to call the background entrypoint's `main`, so its bundle calls it itself;
// no top-level await, so a single-executable stub that `require()`s it can load it
function backgroundPlugin(file: string) {
  return {
    name: "winui-background",
    resolveId(id: string) {
      return id === BACKGROUND_ID ? id : undefined;
    },
    load(id: string) {
      const isBackground = id === BACKGROUND_ID;
      return isBackground
        ? `import { keepRunningOnUncaught, reportUiError } from "winui-svelte/bootstrap";
import entry from ${JSON.stringify(file)};
keepRunningOnUncaught();
Promise.resolve(entry.main({ args: process.argv.slice(2), isDev: false })).catch(error => {
  reportUiError({ error, origin: "the background's main" });
});
`
        : undefined;
    }
  };
}

function isBackgroundFile(file: string) {
  const { name, dir } = path.parse(file);
  return name === "background" || (name === "index" && path.basename(dir) === "background");
}

function configOf({ root, name, file, outDirectory, isMinified, isFirst, isBackground, appId, threadFormat }: {
  root: string;
  appId: string | undefined;
  threadFormat: ThreadFormat;
  name: string;
  file: string;
  isBackground: boolean;
  outDirectory: string;
  isMinified: boolean;
  isFirst: boolean;
}) {
  const { resolve } = windowConfig();
  const conditions = resolve?.conditions ?? [];
  const config: InlineConfig = {
    configFile: false,
    root,
    logLevel: "warn",
    plugins: isBackground ? [winuiSvelte(), backgroundPlugin(file)] : [winuiSvelte()],
    resolve: {
      conditions
    },
    ssr: {
      noExternal: true,
      resolve: {
        conditions
      }
    },
    define: {
      __WINUI_DEV__: "false",
      __WINUI_APP_ID__: appId === undefined ? "undefined" : JSON.stringify(appId),
      // The default drops the runner-format branch of `loadThreadModule`
      __WINUI_THREAD_FORMAT__: threadFormat === ThreadFormat.RUNNER ? JSON.stringify(threadFormat) : "undefined"
    },
    build: {
      ssr: true,
      outDir: outDirectory,
      emptyOutDir: isFirst,
      minify: isMinified,
      target: "node24",
      rollupOptions: {
        external: [NATIVE_MODULE, ADDON_MODULE],
        input: {
          [name]: isBackground ? BACKGROUND_ID : file
        },
        output: {
          format: "es",
          entryFileNames: "[name].js",
          codeSplitting: false
        }
      }
    }
  };
  return config;
}

/**
 * Builds the app for Node alone: every module, Svelte's runtime and the
 * package included, becomes plain JavaScript in `outDirectory`, one file per
 * entry, so `node main.js` starts the app with no Vite dev server and no
 * Svelte compiler. The components and the package's rune modules are compiled
 * for the client (the renderer draws through the tree), Svelte resolves to
 * its browser build (the one that mounts). What the app reads at run time is
 * written beside the bundle, so the output folder runs on its own, with no
 * `node_modules` of the app and no copy of this package: `@microsoft/dynwinrt`,
 * the native module (an import Node resolves from the `node_modules` in that
 * folder), the Windows App SDK bootstrapper in `bin/<arch>` and the resource
 * catalogue in `css`. A bundle that imports one of the package's own native
 * addons gets that addon too, and a `package.json` naming it. They are for the architecture of the machine that builds.
 *
 * @param options - The app's folder, entries and output.
 * @returns The names of the files written, relative to `outDirectory`.
 */
export async function buildApp({ root, entries = {}, outDirectory, isMinified = false, selfContained, executable, config = {}, appId, threadFormat = ThreadFormat.BUNDLE, threads }: BuildAppOptions) {
  const discovered = discoverEntrypoints(root);
  const { [Entrypoint.TRAY]: trayFile, ...appEntries } = {
    ...discovered,
    ...entries
  };
  const isTrayOnly = Object.keys(appEntries).length === 0;
  const isEmpty = isTrayOnly && trayFile === undefined;
  if (isEmpty) {
    throw new Error(`no entries: pass \`entries\` or add files to ${path.join(root, ENTRYPOINTS_FOLDER)}`);
  }

  const files: string[] = [];
  for (const [i, [name, file]] of Object.entries(appEntries).entries()) {
    const result = await build(
      mergeConfig(
        configOf({
          root,
          name,
          file,
          outDirectory,
          isMinified,
          isFirst: i === 0,
          appId,
          threadFormat,
          isBackground: file === discovered[Entrypoint.MAIN] && isBackgroundFile(file)
        }), config
      )
    );
    const outputs = Array.isArray(result) ? result : [result];
    files.push(...outputs.flatMap(output => "output" in output ? output.output.map(item => item.fileName) : []));
  }

  const hasTray = trayFile !== undefined;
  if (hasTray) {
    files.push(
      ...await buildTray({
        root,
        file: trayFile,
        outDirectory,
        isFirst: isTrayOnly,
        isMinified,
        config
      })
    );
  }

  const isRunnerFormat = threadFormat === ThreadFormat.RUNNER;
  if (isRunnerFormat) {
    const { buildRunnerThreads } = await import("./runner-format/build-runner.ts");
    files.push(
      ...await buildRunnerThreads({
        root,
        outDirectory,
        threads
      })
    );
  }

  writeRuntimeKit(outDirectory);
  const isExecutable = executable !== undefined;
  if (isExecutable) {
    const { writeSingleExecutable } = await import("./single-executable/write.ts");
    files.push(
      ...await writeSingleExecutable({
        root,
        outDirectory,
        files,
        executable,
        selfContained
      })
    );
    return files;
  }

  const isSelfContained = selfContained !== undefined;
  if (isSelfContained) {
    await writeSelfContainedRuntime({
      ...selfContained,
      outDirectory
    });
  }

  return files;
}
