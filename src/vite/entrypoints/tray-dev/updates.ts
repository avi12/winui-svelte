import type { TrayReply } from "./protocol.ts";
import path from "node:path";
import { normalizePath } from "vite";

/** How the dev server reaches the tray; a test stands in for it. */
export interface TrayLink {
  /** Asks the running tray to load its entrypoint again; null when none runs. */
  request(): Promise<TrayReply | null>;
  /** Starts the built `tray.js`, detached, and says how its first load went. */
  start(): Promise<TrayReply>;
}

/**
 * Brings the tray up to the build on disk: the running one is updated in
 * place and is never stopped, and one is started only when none runs.
 *
 * @param link - The tray.
 * @returns The tray's reply.
 */
export async function updateTray(link: TrayLink) {
  return await link.request() ?? link.start();
}

/**
 * The files the tray is made of: the entrypoint at first, then every module of
 * the last good build (Rollup's `moduleIds`), wherever it sits. A failed build
 * leaves the set as it was.
 *
 * @param entrypoint - The entrypoint's file.
 * @returns `has` for a changed file and `replace` for a build's modules.
 */
export function trayFiles(entrypoint: string) {
  let files = new Set([normalizePath(path.resolve(entrypoint))]);
  return {
    has: (file: string) => files.has(normalizePath(path.resolve(file))),
    replace(modules: readonly string[]) {
      files = new Set([...modules, entrypoint].map(module => normalizePath(path.resolve(module))));
    }
  };
}

/** What `trayLifecycle` needs. */
export interface TrayLifecycleOptions {
  /** The tray entrypoint's file now, or undefined when the app has none. */
  readonly discover: () => string | undefined;
  /** Makes the development of one entrypoint. */
  readonly develop: (file: string) => ReturnType<typeof trayDevelopment>;
}

/**
 * Follows the tray entrypoint through the run: with none at the start, the
 * tray starts when one appears; once there is one, file events go to it.
 *
 * @param options - Where the entrypoint is and what develops it.
 * @returns `begin` for the first look and `changed` for a file event of any kind.
 */
export function trayLifecycle({ discover, develop }: TrayLifecycleOptions) {
  let running: ReturnType<typeof trayDevelopment> | undefined;

  async function begin() {
    const file = discover();
    const isAbsent = running !== undefined || file === undefined;
    if (isAbsent) {
      return;
    }

    running = develop(file);
    await running.start();
  }

  return {
    begin,
    async changed(file: string) {
      if (running === undefined) {
        await begin();
        return;
      }

      await running.changed(file);
    }
  };
}

/** The dev server's side of the tray, with the build and the update as seams. */
export interface TrayDevelopmentOptions {
  readonly build: () => Promise<unknown>;
  readonly apply: () => Promise<unknown>;
  /** Whether a changed file belongs to the tray entrypoint. */
  readonly isTrayFile: (file: string) => boolean;
}

/**
 * Builds and starts the tray, and rebuilds and updates it when one of its
 * files changes; changes that arrive during a build are folded into one more.
 *
 * @param options - The build, the update and which files count.
 * @returns `start` for the first run and `changed` for a file event.
 */
export function trayDevelopment({ build, apply, isTrayFile }: TrayDevelopmentOptions) {
  let isBuilding = false;
  let isAgain = false;

  async function run() {
    if (isBuilding) {
      isAgain = true;
      return;
    }

    isBuilding = true;
    try {
      do {
        isAgain = false;
        await build();
        await apply();
      } while (isAgain);
    } finally {
      isBuilding = false;
    }
  }

  return {
    start: run,
    async changed(file: string) {
      if (isTrayFile(file)) {
        await run();
      }
    }
  };
}
