import type { Part } from "./parts/define-part.ts";
import { runParts } from "./parts/run-parts.ts";
import { BACKGROUND_PARTS, trackBackground } from "./parts/track-background.ts";
import type { WindowConfig } from "#src/config/define-config.js";

declare global {
  /**
   * True under `winui dev`, and replaced by `false` in a build, so a branch on it (a dynamic import of
   * `winui-svelte/vite`, a dev-only module) is dropped from the bundle.
   */
  var __WINUI_DEV__: boolean;
}

/** What the background entrypoint receives when the host process starts. */
export interface BackgroundContext {
  /** The command-line arguments after the host's own. */
  readonly args: readonly string[];
  /** Whether the app runs under `winui dev`. */
  readonly isDev: boolean;
}

/** What `entrypoints/background.ts` default-exports. */
export interface BackgroundEntrypoint {
  readonly kind: "background";
  main(context: BackgroundContext): void | Promise<void>;
}

/** What `entrypoints/window.ts` default-exports. */
export interface WindowEntrypoint extends WindowConfig {
  readonly kind: "window";
  /** Runs on the UI thread once, before the window shows. */
  main?(): void | Promise<void>;
}

/** What `defineBackground` takes. */
export interface BackgroundOptions {
  /**
   * The pieces of the app built once at start; they start in order, and a save restarts only the ones it changed.
   * Give a function (`parts: () => [storage, tray]`) when the parts are declared in other modules: it is read again
   * at every save, so a part whose module changed is the new one.
   */
  readonly parts?: readonly Part[] | (() => readonly Part[]);
  /** Runs once, after the parts started. A save that changes it does not run it again. */
  main?(context: BackgroundContext): void | Promise<void>;
}

/**
 * Declares the host process: the default export of `entrypoints/background.ts`.
 *
 * @example
 * export default defineBackground({ parts: [storage, tray], main({ isDev }) { log(isDev); } });
 * @param options - The `parts` the process runs, and `main`, called once when it has started.
 * @returns The declaration the CLI reads.
 */
export function defineBackground({ parts = [], main }: BackgroundOptions) {
  function readParts() {
    return typeof parts === "function" ? parts() : parts;
  }

  if (__WINUI_DEV__) {
    trackBackground({
      parts: readParts,
      main
    });
  }

  return {
    kind: "background",
    async main(context: BackgroundContext) {
      await runParts({
        name: BACKGROUND_PARTS,
        parts: readParts,
        ...context
      });
      await main?.(context);
    }
  } satisfies BackgroundEntrypoint;
}

/**
 * Declares the window: the default export of `entrypoints/window.ts`; its size and title override `winui.config.ts`.
 *
 * @example
 * export default defineWindow({ title: "Any STT", width: 480 });
 * @param options - The window's first look and an optional UI-thread `main`.
 * @returns The declaration the CLI reads.
 */
export function defineWindow(options: Omit<WindowEntrypoint, "kind">) {
  return {
     ...options,
     kind: "window" 
  };
}
