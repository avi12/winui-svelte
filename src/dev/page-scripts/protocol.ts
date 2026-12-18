/** The `globalThis` symbol (through `Symbol.for`) the page keeps its page scripts under. */
export const PAGE_SCRIPTS_KEY = "winui-svelte.page-scripts";

/** How a run of a page script ended. */
export const PageScriptOutcome = {
  /** No earlier version was running: the first load. */
  STARTED: "started",
  /** The earlier version handed its parts over and the new one runs. */
  SWAPPED: "swapped",
  /** The new version threw; the earlier one runs again. */
  ROLLED_BACK: "rolled-back"
} as const;
/** One of the `PageScriptOutcome` values. */
export type PageScriptOutcome = typeof PageScriptOutcome[keyof typeof PageScriptOutcome];

/** What a page script reports of its own run, for the dev log and the swap report. */
export interface PageScriptResult {
  readonly name: string;
  readonly outcome: PageScriptOutcome;

  /** The parts that failed their guard and were made again, by name. */
  readonly rebuilt: readonly string[];

  /** Why the new version did not run, when it threw. */
  readonly error?: string;
}
