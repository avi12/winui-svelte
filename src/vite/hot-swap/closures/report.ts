import path from "node:path";

/** What one swap did to the closures of a module. */
export interface ClosureSwapReport {
  /** The module's file. */
  file: string;
  /** How many sites the module has that are swapped (the others are in `unswappable`). */
  sites: number;
  /** The sites whose code changed, with how many closures made before the swap now run the new code. */
  repointed: readonly {
    site: string;
    closures: number;
  }[];
  /** The sites whose captured variables changed in a way that keeps older closures on the code they had. */
  kept: readonly {
    site: string;
    reason: string;
  }[];
  /** The sites that cannot be swapped, with the reason (a closure there keeps its code for good). */
  unswappable: readonly {
    site: string;
    reason: string;
  }[];
}

const QUEUE_KEY = Symbol.for("winui-svelte:closure-swap-reports");
// Reports nobody takes are dropped, oldest first.
const QUEUE_LIMIT = 64;

function queueOf() {
  const existing: unknown = Object.getOwnPropertyDescriptor(globalThis, QUEUE_KEY)?.value;
  if (Array.isArray(existing)) {
    return existing;
  }

  const created: unknown[] = [];
  Object.defineProperty(globalThis, QUEUE_KEY, {
    value: created,
    configurable: true
  });
  return created;
}

function isReport(value: unknown): value is ClosureSwapReport {
  return typeof value === "object" && value !== null && "file" in value && "repointed" in value;
}

/** Leaves the report of a swap for the module runner (`swapping-runner.ts`) to take. */
export function publishClosureReport(report: ClosureSwapReport) {
  const queue = queueOf();
  queue.push(report);
  queue.splice(0, Math.max(queue.length - QUEUE_LIMIT, 0));
}

/** Takes the reports of the swaps of `file` that have been published since the last call. */
export function takeClosureReports(file: string) {
  const queue = queueOf();
  const taken = queue.filter(isReport).filter(report => path.normalize(report.file) === path.normalize(file));
  queue.splice(0, queue.length, ...queue.filter(entry => !taken.includes(entry)));
  return taken;
}
