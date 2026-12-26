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

/** The dev server's side of the tray, with everything it does as seams. */
export interface TrayDevelopmentOptions {
  /** The tray entrypoint's file now, or undefined when the app has none; throws when it is declared twice. */
  readonly discover: () => string | undefined;
  /** Waits for a move of the entrypoint to have written all of it. */
  readonly settle: () => Promise<unknown>;
  readonly build: (file: string) => Promise<unknown>;
  /** Brings the running tray up to the build. */
  readonly apply: () => Promise<unknown>;
  /** Takes the running tray away, if one runs. */
  readonly remove: () => Promise<unknown>;
  /** Whether a changed file belongs to the tray: its entrypoint, wherever that may be, or what the build read. */
  readonly isTrayFile: (file: string) => boolean;
}

/**
 * Builds and starts the tray, and rebuilds and updates it when one of its
 * files changes; changes that arrive during a build are folded into one more.
 * The entrypoint is looked for at each build and at no other time, so one that
 * appears starts the tray, one that moved is followed, and one that is gone
 * takes the tray with it.
 *
 * @param options - The entrypoint, the build, the update and which files count.
 * @returns `start` for the first run and `changed` for a file event.
 */
export function trayDevelopment({ discover, settle, build, apply, remove, isTrayFile }: TrayDevelopmentOptions) {
  let isRunning = false;
  let isAgain = false;

  // A move is two events, between which the entrypoint is nowhere or twice
  async function entrypoint() {
    try {
      const file = discover();
      if (file !== undefined) {
        return file;
      }
    } catch {
      // Said below, if it is still so
    }

    await settle();
    return discover();
  }

  async function bringUp() {
    const file = await entrypoint();
    if (file === undefined) {
      await remove();
      return;
    }

    await build(file);
    await apply();
  }

  async function run() {
    if (isRunning) {
      isAgain = true;
      return;
    }

    isRunning = true;
    try {
      await bringUp();
    } finally {
      isRunning = false;

      // Also after a failure: the change that came during it may repair it
      if (isAgain) {
        isAgain = false;
        await run();
      }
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
