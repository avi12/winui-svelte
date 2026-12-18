import type { KeptOutcome } from "./dev-registry.ts";
import type { PageScriptResult } from "#src/dev/page-scripts/protocol.js";
import { devRegistry } from "./dev-registry.ts";

/** A site a swap could not take, and why. */
export interface DevUnswappable {
  /** What could not swap: a file, a module or a call site. */
  readonly subject: string;
  readonly reason: string;
}

/**
 * What one committed swap did. The fields are what the swap knows today;
 * closure counts and unswappable sites of the hot-swap transform are added as
 * optional fields, so a listener written now keeps working.
 */
export interface DevSwapReport {
  /** The modules that evaluated again, as absolute paths. */
  readonly modules: readonly string[];

  /** What `kept` did while they evaluated: the objects the swap re-pointed the code at, or made again. */
  readonly kept: readonly KeptOutcome[];

  /** The entries of dev workers whose source changed: each starts again at its next use. */
  readonly workers: readonly string[];

  /** The page scripts the swap handed over, with the parts each rebuilt. */
  readonly pageScripts?: readonly PageScriptResult[];

  /** What the extension sync copied, when the swap is one (`attachExtension`). */
  readonly extension?: {
    readonly copied: number;
    readonly removed: number;
  };

  /** What could not swap, and why. */
  readonly unswappable: readonly DevUnswappable[];

  /** What the swap did to the closures the old code had made, when a swapped module has closures. */
  readonly closures?: {
    /** How many closures now run the new code. */
    readonly repointed: number;

    /** How many closure sites the swapped modules have. */
    readonly total: number;

    /** The sites whose code changed, with how many closures of each now run the new code. */
    readonly sites: readonly {
      readonly site: string;
      readonly closures: number;
    }[];
  };
}

/** A swap that did not apply: the old code is still live. */
export interface DevSwapRollback {
  /** The modules whose swap failed. */
  readonly modules: readonly string[];
  readonly error: Error;
}

const STALE_NOTICE_DELAY_MILLISECONDS = 500;

/**
 * Calls `listener` after a swap committed, with what it did. A swap that was
 * rolled back does not call it (`onDevSwapRolledBack` does).
 *
 * ```ts
 * onDevSwap(report => rebuildCaches(report.modules));
 * ```
 *
 * @param listener - Called once per committed swap.
 * @returns A function that removes the listener.
 */
export function onDevSwap(listener: (report: DevSwapReport) => void) {
  const { commitListeners } = devRegistry();
  commitListeners.add(listener);
  return () => commitListeners.delete(listener);
}

/**
 * Calls `listener` after a swap failed and the old code stayed live, with the
 * error (a compile error, or a module that threw while it evaluated).
 *
 * @param listener - Called once per rolled-back swap.
 * @returns A function that removes the listener.
 */
export function onDevSwapRolledBack(listener: (rollback: DevSwapRollback) => void) {
  const { rollbackListeners } = devRegistry();
  rollbackListeners.add(listener);
  return () => rollbackListeners.delete(listener);
}

/**
 * Notes a site the swap could not take, for the next report to name.
 *
 * @param unswappable - What it was and why.
 */
export function noteUnswappable(unswappable: DevUnswappable) {
  devRegistry().unswappable.push(unswappable);
}

/**
 * Notes that the worker of `entry` ended because its source changed. A swap
 * report names it if one follows within a moment; otherwise a line of its own does.
 *
 * @param entry - The entry's name in `build.entries`.
 */
export function markWorkerStale(entry: string) {
  const { staleWorkers } = devRegistry();
  staleWorkers.add(entry);
  setTimeout(() => {
    if (staleWorkers.delete(entry)) {
      process.stderr.write(`the ${entry} worker ended on a source change; it starts again at its next use\n`);
    }
  }, STALE_NOTICE_DELAY_MILLISECONDS).unref();
}

/**
 * Builds the report of a swap that committed, from the files it evaluated and
 * what the registry gathered meanwhile, and calls the listeners.
 *
 * @param options - The files that evaluated again (`modules`) and the closure counts of the swap (`closures`).
 * @returns The report, for the dev log.
 */
export function commitSwap({ modules, closures, pageScripts, extension }: {
  readonly extension?: DevSwapReport["extension"];
  readonly modules: readonly string[];
  readonly pageScripts?: readonly PageScriptResult[];
  readonly closures?: DevSwapReport["closures"];
}) {
  const registry = devRegistry();
  const report: DevSwapReport = {
    modules,
    ...closures !== undefined && {
       closures 
    },
    ...pageScripts !== undefined && {
       pageScripts 
    },
    ...extension !== undefined && {
       extension 
    },
    kept: registry.keptOutcomes.splice(0),
    workers: [...registry.staleWorkers],
    unswappable: registry.unswappable.splice(0)
  };
  registry.staleWorkers.clear();
  for (const listener of registry.commitListeners) {
    listener(report);
  }

  return report;
}

/**
 * Tells the listeners a swap did not apply, and drops what the failed swap gathered.
 *
 * @param rollback - The modules and the error.
 */
export function rollBackSwap(rollback: DevSwapRollback) {
  const registry = devRegistry();
  registry.keptOutcomes.length = 0;
  registry.unswappable.length = 0;
  for (const listener of registry.rollbackListeners) {
    listener(rollback);
  }
}

function countOf({ count, noun }: { readonly count: number; readonly noun: string }) {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/**
 * The one dev log line of a swap: what swapped, what was re-pointed, which
 * workers restart at their next use and what could not swap.
 *
 * @param report - The committed swap.
 * @returns The line, without a line break.
 */
export function formatSwapReport(report: DevSwapReport) {
  const parts = [`swapped ${countOf({
    count: report.modules.length,
    noun: "module"
  })}`];
  const reused = report.kept.filter(item => !item.isRecreated).map(item => item.name);
  const recreated = report.kept.filter(item => item.isRecreated).map(item => item.name);
  if (reused.length > 0) {
    parts.push(
      `${countOf({
      count: reused.length,
      noun: "kept object"
    })} reused (${reused.join(", ")})`
    );
  }

  if (recreated.length > 0) {
    parts.push(
      `${countOf({
      count: recreated.length,
      noun: "kept object"
    })} made again (${recreated.join(", ")})`
    );
  }

  if (report.closures !== undefined) {
    const closures = countOf({
      count: report.closures.repointed,
      noun: "closure"
    });
    const sites = countOf({
      count: report.closures.total,
      noun: "site"
    });
    parts.push(`${closures} re-pointed across ${sites}`);
  }

  for (const { name, rebuilt } of report.pageScripts ?? []) {
    const rebuiltNote = rebuilt.length === 0 ? "" : `, rebuilt ${rebuilt.join(", ")}`;
    parts.push(`page script ${name} swapped${rebuiltNote}`);
  }

  if (report.extension !== undefined) {
    const removedNote = report.extension.removed === 0 ? "" : `, ${report.extension.removed} removed`;
    parts.push(`extension reloaded (${report.extension.copied} copied${removedNote})`);
  }

  if (report.workers.length > 0) {
    parts.push(`workers restart at their next use (${report.workers.join(", ")})`);
  }

  for (const { subject, reason } of report.unswappable) {
    parts.push(`not swapped: ${subject} (${reason})`);
  }

  return parts.join("; ");
}
