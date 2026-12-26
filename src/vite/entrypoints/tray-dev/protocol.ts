/**
 * What the dev server and the running dev tray say to each other. The tray's
 * bundle imports this, so it holds no dependency.
 */
export const UPDATE_REQUEST = "update";

/** Asks the tray to take its icons away and end: the app has no tray entrypoint any more. */
export const REMOVE_REQUEST = "remove";

/** The tray's answer: whether it now runs the entrypoint on disk, and why not. */
export type TrayReply = {
  readonly ok: true;
} | {
  readonly ok: false;
  readonly error: string;
};

/**
 * The tray generation: the entrypoint and the code that makes its icons, in a
 * bundle the running tray loads again on each update. `tray.js` beside it is
 * the kernel, which holds the pipe and the guid and is never replaced.
 */
export const GENERATION_BUNDLE_FILE = "tray-generation.js";
