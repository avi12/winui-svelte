// On the realm, not in a module: in dev a module graph rebuilt in place
// evaluates the background's runner again, and its `main` must not run a
// second time (a second `main` is a second instance of the app, which a
// single-instance app ends)
const STARTED_KEY = Symbol.for("winui-svelte.background-started");

interface StartedScope {
  readonly globalThis: unknown;
  [STARTED_KEY]?: boolean;
}

function startedScope() {
  const scope: StartedScope = globalThis;
  return scope;
}

/** Whether the dev background's entry has loaded, so its `main` runs or ran. */
export function hasEntryStarted() {
  return startedScope()[STARTED_KEY] === true;
}

/** Records that the dev background's entry has loaded, before its `main` runs. */
export function markEntryStarted() {
  startedScope()[STARTED_KEY] = true;
}
