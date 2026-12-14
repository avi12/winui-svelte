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

/**
 * Declares the host process: the default export of `entrypoints/background.ts`.
 *
 * @example
 * export default defineBackground({ main({ isDev }) { startServices(isDev); } });
 * @param options - `main`, called once when the process starts.
 * @returns The declaration the CLI reads.
 */
export function defineBackground(options: Omit<BackgroundEntrypoint, "kind">) {
  return {
     ...options,
     kind: "background" 
  };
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
