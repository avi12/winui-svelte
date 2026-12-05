import type { TrayReply } from "./protocol.ts";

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
