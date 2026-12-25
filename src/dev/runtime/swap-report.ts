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

  /** The entries of the dev workers that swapped in place, when the swap is a worker's. */
  readonly workers: readonly string[];

  /** The page scripts the swap handed over, with the parts each rebuilt. */
  readonly pageScripts?: readonly PageScriptResult[];

  /** What the extension sync copied, when the swap is one (`attachExtension`). */
  readonly extension?: {
    readonly copied: number;
    readonly removed: number;

    /** Whether the extension reloaded; `false` when it took the files live (a reload when absent). */
    readonly isReloaded?: boolean;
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
 * Notes a kept value a swap carried over (or, when its identity could not be
 * kept, made again), for the next report to name.
 *
 * @param migrated - The value's name and what became of it.
 */
export function noteMigrated({ subject, how }: {
  readonly subject: string;
  readonly how: string;
}) {
  devRegistry().keptOutcomes.push({
    name: subject,
    isRecreated: false,
    how
  });
}

/**
 * Notes what a component's hot update did with its `$state`, for the next
 * report to name.
 *
 * @param outcome - The component's file name, how many states it kept, and those that started over with the reason.
 */
export function noteComponentState({ component, kept, startedOver }: {
  readonly component: string;
  readonly kept: number;
  readonly startedOver: readonly {
    readonly name: string;
    readonly reason: string;
  }[];
}) {
  if (kept > 0) {
    noteMigrated({
      subject: component,
      how: countOf({
        count: kept,
        noun: "state"
      })
    });
  }

  devRegistry().keptOutcomes.push(
    ...startedOver.map(({ name, reason }) => ({
    name: `${name} of ${component}`,
    isRecreated: true,
    how: reason
  }))
  );
}

/**
 * Builds the report of a swap that committed, from the files it evaluated and
 * what the registry gathered meanwhile, and calls the listeners.
 *
 * @param options - The files that evaluated again (`modules`), the closure counts of the swap (`closures`) and the dev workers that swapped (`workers`, by entry name).
 * @returns The report, for the dev log.
 */
export function commitSwap({ modules, closures, pageScripts, extension, workers = [] }: {
  readonly extension?: DevSwapReport["extension"];
  readonly modules: readonly string[];
  readonly workers?: readonly string[];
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
    workers,
    unswappable: registry.unswappable.splice(0)
  };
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

function keptNotes({ report, isRecreated }: { readonly report: DevSwapReport; readonly isRecreated: boolean }) {
  const items = report.kept.filter(item => item.isRecreated === isRecreated);
  return {
    plain: items.filter(item => item.how === undefined).map(item => item.name),
    carried: items.filter(item => item.how !== undefined).map(item => `${item.name}: ${item.how}`)
  };
}

function keptSections(report: DevSwapReport) {
  const reused = keptNotes({
     report,
     isRecreated: false 
  });
  const recreated = keptNotes({
     report,
     isRecreated: true 
  });
  const sections = [
    {
       notes: reused.plain,
       text: (list: string) => `${countOf({
       count: reused.plain.length,
       noun: "kept object" 
    })} reused (${list})` 
    },
    {
       notes: reused.carried,
       text: (list: string) => `kept state carried over (${list})` 
    },
    {
       notes: recreated.plain,
       text: (list: string) => `${countOf({
       count: recreated.plain.length,
       noun: "kept object" 
    })} made again (${list})` 
    },
    {
       notes: recreated.carried,
       text: (list: string) => `state started over (${list})` 
    }
  ];
  return sections.filter(section => section.notes.length > 0).map(section => section.text(section.notes.join(", ")));
}

function closuresSection(closures: DevSwapReport["closures"]) {
  if (closures === undefined) {
    return [];
  }

  const repointed = countOf({
     count: closures.repointed,
     noun: "closure" 
  });
  const sites = countOf({
     count: closures.total,
     noun: "site" 
  });
  return [`${repointed} re-pointed across ${sites}`];
}

function pageScriptSections(pageScripts: DevSwapReport["pageScripts"]) {
  return (pageScripts ?? []).map(({ name, rebuilt }) => {
    const rebuiltNote = rebuilt.length === 0 ? "" : `, rebuilt ${rebuilt.join(", ")}`;
    return `page script ${name} swapped${rebuiltNote}`;
  });
}

function extensionSection(extension: DevSwapReport["extension"]) {
  if (extension === undefined) {
    return [];
  }

  const removedNote = extension.removed === 0 ? "" : `, ${extension.removed} removed`;
  const verb = extension.isReloaded === false ? "swapped live" : "reloaded";
  return [`extension ${verb} (${extension.copied} copied${removedNote})`];
}

function workersSection(workers: DevSwapReport["workers"]) {
  return workers.length > 0 ? [`workers swapped in place (${workers.join(", ")})`] : [];
}

/**
 * The one dev log line of a swap: what swapped, what was re-pointed, which
 * workers swapped in place and what could not swap.
 *
 * @param report - The committed swap.
 * @returns The line, without a line break.
 */
export function formatSwapReport(report: DevSwapReport) {
  return [
    `swapped ${countOf({
       count: report.modules.length,
       noun: "module" 
    })}`,
    ...keptSections(report),
    ...closuresSection(report.closures),
    ...pageScriptSections(report.pageScripts),
    ...extensionSection(report.extension),
    ...workersSection(report.workers),
    ...report.unswappable.map(({ subject, reason }) => `not swapped: ${subject} (${reason})`)
  ].join("; ");
}
