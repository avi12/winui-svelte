/**
 * What the dev server and the running dev tray say to each other. The tray's
 * bundle imports this, so it holds no dependency.
 */
export const UPDATE_REQUEST = "update";

/** The tray's answer: whether it now runs the entrypoint on disk, and why not. */
export type TrayReply = {
  readonly ok: true;
} | {
  readonly ok: false;
  readonly error: string;
};

/** The bundle of the entrypoint itself, which the running tray loads again on each update. */
export const ENTRY_BUNDLE_FILE = "tray-entry.js";
