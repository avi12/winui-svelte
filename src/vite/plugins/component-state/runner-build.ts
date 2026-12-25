/** The environment variable a runner format build sets (to `1`) around the module server it collects an app's threads from. */
export const RUNNER_BUILD_ENVIRONMENT = "WINUI_SVELTE_RUNNER_BUILD";

const SET = "1";

/**
 * Whether this process is collecting the threads of a runner format build: its
 * module server is a serve run, but what it compiles ships in an installed app,
 * which must carry none of the state keeping a dev run adds.
 */
export function isBuildingRunner() {
  return process.env[RUNNER_BUILD_ENVIRONMENT] === SET;
}
