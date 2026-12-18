/**
 * How a build ships the threads that `loadThreadModule` loads
 * (`build.threadFormat`): kept apart from the runner format's reader, so a
 * bundle of the default format carries no more than this name.
 */
export const ThreadFormat = {
  /** In the entry's bundle, as `bundled()` imports it (the default). */
  BUNDLE: "bundle",
  /** Also as the modules the dev server serves, so a dev run that starts later swaps them in place. */
  RUNNER: "runner"
} as const;

/** One of the values of `ThreadFormat`. */
export type ThreadFormat = typeof ThreadFormat[keyof typeof ThreadFormat];
