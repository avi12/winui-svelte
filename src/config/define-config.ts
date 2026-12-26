import type { BuildAppOptions } from "#src/vite/build.js";
import type { PackageAppOptions } from "#src/vite/msix/options.js";
import { ThreadFormat } from "#src/vite/runner-format/thread-format.js";
import type { InlineConfig } from "vite";
import { z } from "zod";

/** What the app is called and who ships it; every field defaults to the same field of `package.json`. */
export interface ManifestConfig {
  readonly id?: string | undefined;
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly publisher?: string | undefined;
  readonly description?: string | undefined;
  readonly logo?: string | undefined;
}

/** The window's first look. */
export interface WindowConfig {
  readonly title?: string;
  readonly width?: number;
  readonly height?: number;
}

/** Where the app goes to the Microsoft Store. */
export interface SubmitConfig {
  readonly store?: "microsoft";
  readonly productId?: string;
}

/** What `winui.config.ts` exports through `defineConfig`. */
export interface WinuiConfig {
  readonly manifest?: ManifestConfig;
  readonly window?: WindowConfig;
  /** What `buildApp` takes, except `root`; `entries` adds files to those the `entrypoints/` folder names (a name given here wins). */
  /**
   * `winui build`'s options; `threadFormat: "runner"` also ships the threads of
   * `dev.threads` so a dev run that starts later swaps them in place (`ThreadFormat`).
   */
  readonly build?: Omit<BuildAppOptions, "root" | "outDirectory" | "config" | "appId" | "threads"> & { readonly outDirectory?: string };
  /** What `packageApp` takes, except what `manifest` supplies. */
  readonly package?: Partial<PackageAppOptions>;
  readonly submit?: SubmitConfig;
  /** Vite settings merged over the plugin's own. */
  readonly vite?: InlineConfig;
  /** Lifecycle hooks, named as WXT names them. */
  readonly hooks?: HooksConfig;
  /** What `winui dev` needs to know about the app. */
  readonly dev?: DevConfig;
}

/** A script a WebView2 page runs, which a dev run swaps live when its built file changes. */
export interface PageScriptConfig {
  /** The name `attachPageScript` and `devParts.pageScript` find it by. */
  readonly name: string;

  /** The built file (a classic script, such as an IIFE bundle), from the app's folder. */
  readonly file: string;
}

/** The folders of a browser extension: where its build writes, and where the browser loads it from. */
export interface ExtensionConfig {
  readonly buildDir: string;
  readonly installDir: string;
}

/** The sources of the threads an app the OS starts loads through `loadThreadModule`, from the app's folder. */
export interface DevThreadsConfig {
  /** The host's main thread; `entrypoints/main.ts` (or `background.ts`) by default. */
  readonly main?: string;

  /** The UI thread's worker; `entrypoints/window.ts` by default. */
  readonly ui?: string;
}

/** A Vite build an attached dev run keeps building in watch mode. */
export interface ViteDevBuildConfig {
  /** The name its lines in the dev log carry. */
  readonly name: string;

  /** The Vite config it builds, in watch mode, from the app's folder unless it names its own `root`. */
  readonly vite: InlineConfig;
}

/** What a task build's `run` is given. */
export interface DevBuildContext {
  /** Aborted when the dev run stops: the task ends its pipeline and returns. */
  readonly signal: AbortSignal;

  /** Writes a line to the dev log, under the build's name. */
  readonly log: (line: string) => void;
}

/** A pipeline of the app's own (WXT, a script, another bundler) that an attached dev run starts and stops. */
export interface TaskDevBuildConfig {
  /** The name its lines in the dev log carry. */
  readonly name: string;

  /** Runs the pipeline until `signal` aborts; a rejection is reported as the build's failure. */
  readonly run: (context: DevBuildContext) => Promise<void>;
}

/** A build an attached dev run (`winui dev --attach`) owns: a page script's, the extension's, or any side build. */
export type DevBuildConfig = TaskDevBuildConfig | ViteDevBuildConfig;

/** The `dev` group of `winui.config.ts`. */
export interface DevConfig {
  readonly pageScripts?: readonly PageScriptConfig[];

  readonly threads?: DevThreadsConfig;

  readonly builds?: readonly DevBuildConfig[];

  /** The browser extension a dev run keeps in step with its build (`attachExtension`). */
  readonly extension?: ExtensionConfig;

  /**
   * The Vite config file the dev module server loads, from the app's folder,
   * whose plugins should include `winuiSvelte()`; with `vite` above, it is what
   * every dev run and a runner-format build (`build.threadFormat: "runner"`)
   * serve the threads with, so the build and a later run answer the same modules.
   */
  readonly configFile?: string;

  /**
   * Whether a saved component keeps its `$state` (the default); `false` makes
   * each save start the component's state over, and the components it renders
   * be made again. A runner-format build carries none of the state keeping,
   * whatever this says.
   *
   * What a save does not carry over: what the old version's teardown
   * (`onDestroy`, an effect's cleanup) writes to a `$state` is put back, except
   * a mutation of a deep proxy, which stays; an effect that guards on a kept
   * flag is cleaned up but not set up again, as the flag is kept; a `$state` a
   * class field or a helper makes is kept only when the count of states for
   * its label is equal and its initialiser reads no parameter.
   */
  readonly componentState?: boolean;

  /**
   * Whether the components a saved one renders go on as they are, under its new
   * version (the default): an open flyout, popup or dialog stays open, and a
   * list keeps its place. `false` makes each of them again with its `$state`,
   * should an app trip over one that goes on. Without `componentState` they
   * are always made again.
   *
   * One is made again in any case when a context it read is another one, when
   * it takes legacy `<slot>` content, and when it, or the overlay's anchor, is
   * no longer written in the same place.
   */
  readonly componentMoves?: boolean;
  /**
   * Whether the dev server runs in a thread of its own that is replaced while
   * the app runs. False keeps it on the main thread, as
   * `WINUI_DEV_SERVER_THREAD=0` does.
   */
  readonly serverThread?: boolean;
}

/** What a hook is given: the app's folder and where the build wrote. */
export interface BuildContext {
  readonly root: string;
  readonly outDirectory: string;
}

/** The lifecycle hooks `winui.config.ts` may set. */
export interface HooksConfig {
  /** Runs after `winui build` wrote the bundles, for steps such as copying assets into `outDirectory`. */
  readonly "build:done"?: (context: BuildContext) => void | Promise<void>;
}

const KEYS = z.strictObject({
  manifest: z.object({}).loose().optional(),
  window: z.object({}).loose().optional(),
  build: z.object({ threadFormat: z.enum(Object.values(ThreadFormat)).optional() }).loose().optional(),
  package: z.object({}).loose().optional(),
  submit: z.object({}).loose().optional(),
  vite: z.object({}).loose().optional(),
  dev: z.strictObject({
 pageScripts: z.array(
                                       z.strictObject({
     name: z.string(),
     file: z.string() 
  })
                                     ).optional(),
    extension: z.strictObject({
       buildDir: z.string(),
       installDir: z.string() 
    }).optional(),
    threads: z.strictObject({
      main: z.string().optional(),
      ui: z.string().optional()
    }).optional(),
    configFile: z.string().optional(),
    componentState: z.boolean().optional(),
    componentMoves: z.boolean().optional(),
    serverThread: z.boolean().optional(),
    builds: z.array(
      z.union([
        z.strictObject({
          name: z.string(),
          vite: z.object({}).loose()
        }),
        z.strictObject({
          name: z.string(),
          run: z.custom<unknown>(value => typeof value === "function")
        })
      ])
    ).optional()
  }).optional(),
  hooks: z.strictObject({ "build:done": z.custom<unknown>(value => typeof value === "function").optional() }).optional()
});

/**
 * Whether a loaded value is a valid `winui.config.ts` export.
 *
 * @param value - What the config file exported.
 * @returns True when every top-level key is one of the groups.
 */
export function isWinuiConfig(value: unknown): value is WinuiConfig {
  return KEYS.safeParse(value).success;
}

/**
 * Declares an app's settings in `winui.config.ts`, the one file the CLI reads.
 *
 * @example
 * export default defineConfig({ manifest: { name: "Any STT" }, window: { width: 480 } });
 * @param config - The settings; an unknown top-level key is an error.
 * @returns The same settings, typed.
 * @throws {Error} When a top-level key is not one of the groups.
 */
export function defineConfig(config: WinuiConfig) {
  KEYS.parse(config);
  return config;
}
