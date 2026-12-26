import type { Part } from "./define-part.ts";
import { PartStopReason } from "./define-part.ts";
import type { PartGroup } from "./part-group.ts";
import { PartRerun } from "./define-part.ts";
import { PendingPartOutcome } from "#src/dev/kernel/protocol.js";
import { partsRegistry } from "./part-group.ts";
import { orderedParts, startPart, stopPart } from "./part-lifecycle.ts";
import { wiringSignature } from "./wiring-signature.ts";
import { onDevSwap } from "#src/dev/runtime/swap-report.js";

/** Where a part stands, as `listParts` tells it. */
export const PartStatus = {
  RUNNING: "running",
  /** Only a person may start it again. */
  PENDING: "pending",
  /** Not running: it failed to start, or waits for a part it uses. */
  STOPPED: "stopped"
} as const;

type PartStatus = typeof PartStatus[keyof typeof PartStatus];

/** One part as `listParts` shows it. */
interface ListedPart {
  readonly group: string;
  readonly name: string;
  readonly rerun: PartRerun;
  readonly status: PartStatus;
  /** Why it is pending, when it is. */
  readonly reason?: string;
}

export { PendingPartOutcome };

function isAllowed({ part, mayRun }: {
  readonly part: Part;
  readonly mayRun: (name: string) => boolean;
}) {
  const isAsked = part.rerun === PartRerun.ASKED;
  return !isAsked || mayRun(part.name);
}

function pendingReason({ isRunning, isChanged }: {
  readonly isRunning: boolean;
  readonly isChanged: boolean;
}) {
  if (!isRunning) {
    return "not started";
  }

  return isChanged ? "changed" : "uses a part that restarted";
}

function markPending({ group, name, reason }: {
  readonly group: PartGroup;
  readonly name: string;
  readonly reason: string;
}) {
  if (group.pending.get(name) === reason) {
    return;
  }

  group.pending.set(name, reason);
  group.say(`part ${name} is pending (${reason}): run it with \`winui part ${name}\` or start the app again`);
}

// A part restarts when its wiring changed or a part it uses restarts; an ASKED
// one is only marked pending, and the parts that use it keep running as they are
function planOf({ group, parts, mayRun, forced }: {
  readonly group: PartGroup;
  readonly parts: readonly Part[];
  readonly mayRun: (name: string) => boolean;
  readonly forced: string | undefined;
}) {
  const names = new Set(parts.map(part => part.name));
  const stops = new Set([...group.running.keys()].filter(name => !names.has(name)));
  const starts = new Set<string>();
  for (const name of stops) {
    group.pending.delete(name);
    group.carried.delete(name);
  }

  for (const part of parts) {
    const running = group.running.get(part.name);
    const isUsingRestarted = (part.uses ?? []).some(use => starts.has(use));
    const isChanged = running !== undefined && (part.name === forced || wiringSignature(part) !== running.signature);
    const isAffected = running === undefined || isChanged || isUsingRestarted;
    if (!isAffected) {
      group.pending.delete(part.name);
      continue;
    }

    if (!isAllowed({
      part,
      mayRun
    })) {
      markPending({
        group,
        name: part.name,
        reason: pendingReason({
          isRunning: running !== undefined,
          isChanged
        })
      });
      continue;
    }

    starts.add(part.name);

    if (running !== undefined) {
      stops.add(part.name);
    }
  }

  return {
    stops,
    starts
  };
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

async function stopAll({ group, stops, starts }: {
  readonly group: PartGroup;
  readonly stops: ReadonlySet<string>;
  readonly starts: ReadonlySet<string>;
}) {
  for (const name of [...group.running.keys()].reverse()) {
    if (!stops.has(name)) {
      continue;
    }

    try {
      await stopPart({
        group,
        name,
        reason: starts.has(name) ? PartStopReason.RESTART : PartStopReason.REMOVED
      });
      group.say(`part ${name} stopped`);
    } catch (error) {
      group.say(`part ${name} threw while it stopped: ${messageOf(error)}`);
    }
  }
}

async function startAll({ group, parts, starts }: {
  readonly group: PartGroup;
  readonly parts: readonly Part[];
  readonly starts: ReadonlySet<string>;
}) {
  for (const part of parts) {
    if (!starts.has(part.name)) {
      continue;
    }

    const missing = part.uses?.find(use => !group.running.has(use));
    if (missing !== undefined) {
      group.say(`part ${part.name} waits for ${missing}, which is not running`);
      continue;
    }

    try {
      const value = await startPart({
        group,
        part
      });
      group.running.set(part.name, {
        part,
        value,
        signature: wiringSignature(part)
      });
      group.pending.delete(part.name);
      group.say(`part ${part.name} started`);
    } catch (error) {
      group.say(`part ${part.name} threw while it started: ${messageOf(error)}`);
    }
  }
}

async function reconcile({ group, mayRun, forced }: {
  readonly group: PartGroup;
  readonly mayRun: (name: string) => boolean;
  readonly forced?: string;
}) {
  let parts: readonly Part[];
  try {
    parts = orderedParts(group.definitions());
  } catch (error) {
    group.say(`parts of ${group.name} not applied: ${messageOf(error)}`);
    return;
  }

  const { stops, starts } = planOf({
    group,
    parts,
    mayRun,
    forced
  });
  await stopAll({
    group,
    stops,
    starts
  });
  await startAll({
    group,
    parts,
    starts
  });
}

function enqueue({ group, task }: {
  readonly group: PartGroup;
  readonly task: () => Promise<void>;
}) {
  // Once the app quits, every part is stopped for good: a save or `winui part` starts none again
  function runUnlessQuitting() {
    const isQuitting = partsRegistry().quitting !== undefined;
    return isQuitting ? undefined : task();
  }

  group.queue = group.queue.then(runUnlessQuitting).catch((error: unknown) => {
    group.say(`parts of ${group.name} failed: ${messageOf(error)}`);
  });
  return group.queue;
}

/**
 * Starts the parts of a group for the first time under `winui dev`: all of
 * them, ASKED ones too. A part that throws is reported and tried again at the next save.
 *
 * @param group - The group.
 * @returns Resolves when the parts have started.
 */
export function startParts(group: PartGroup) {
  return enqueue({
    group,
    task: () => reconcile({
      group,
      mayRun: () => true
    })
  });
}

/**
 * Brings the running parts in line with the code after a swap: only a part whose wiring changed, and the parts that use it,
 * restart. An ASKED part never does.
 *
 * @param group - The group.
 * @returns Resolves when the sync is done.
 */
function syncParts(group: PartGroup) {
  return enqueue({
    group,
    task: () => reconcile({
      group,
      mayRun: () => false
    })
  });
}

/**
 * Syncs the group after every committed swap, through the listener of the
 * code that is current: a second call replaces the first.
 *
 * @param group - The group.
 */
export function watchParts(group: PartGroup) {
  group.unwatch?.();
  group.unwatch = onDevSwap(() => {
    void syncParts(group);
  });
}

/**
 * Takes the parts a newer evaluation of the entry declares, for the next sync.
 *
 * @param options - The group and its new `parts`.
 */
export function updateParts({ group, parts }: {
  readonly group: PartGroup;
  readonly parts: () => readonly Part[];
}) {
  group.definitions = parts;
  watchParts(group);
}

/**
 * Runs an ASKED part, once: stops it when it runs, starts it with what its
 * stop returned, and restarts the parts that use it.
 *
 * @param name - The part's name, from `listParts`.
 * @returns Whether it ran; it does not when the part is not pending.
 */
export async function runPendingPart(name: string) {
  const group = [...partsRegistry().groups.values()].find(candidate => candidate.pending.has(name));
  if (group === undefined) {
    return PendingPartOutcome.NOT_PENDING;
  }

  await enqueue({
    group,
    task: () => reconcile({
      group,
      mayRun: asked => asked === name,
      forced: name
    })
  });
  return PendingPartOutcome.RAN;
}

function statusOf({ isPending, isRunning }: {
  readonly isPending: boolean;
  readonly isRunning: boolean;
}) {
  if (isPending) {
    return PartStatus.PENDING;
  }

  return isRunning ? PartStatus.RUNNING : PartStatus.STOPPED;
}

/**
 * Lists every part of every group with its status.
 *
 * @returns The parts, groups in the order they started.
 */
export function listParts() {
  const listed: ListedPart[] = [];
  for (const group of partsRegistry().groups.values()) {
    for (const part of group.definitions()) {
      const reason = group.pending.get(part.name);
      const isRunning = group.running.has(part.name);
      listed.push({
        group: group.name,
        name: part.name,
        rerun: part.rerun ?? PartRerun.AUTO,
        status: statusOf({
          isPending: reason !== undefined,
          isRunning
        }),
        ...reason !== undefined && {
           reason 
        }
      });
    }
  }

  return listed;
}
