import type { Part } from "./define-part.ts";
import { PartStopReason } from "./define-part.ts";
import type { FollowedSnapshot, PartGroup, RunningPart } from "./part-group.ts";
import { PartRerun } from "./define-part.ts";
import { PendingPartOutcome } from "#src/dev/kernel/protocol.js";
import { partsRegistry } from "./part-group.ts";
import { orderedParts, startPart, stopPart } from "./part-lifecycle.ts";
import { comparableModule, partModule } from "./part-module.ts";
import { wiringSignature } from "./wiring-signature.ts";
import type { DevSwapReport } from "#src/dev/runtime/swap-report.js";
import { functionRevision } from "#src/dev/runtime/function-revisions.js";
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

// What `follows` names now; a part whose `follows` throws follows nothing, which a later save may mend
function followedOf(part: Part) {
  try {
    return (part.follows?.() ?? []).map(followed => ({
      followed,
      revision: functionRevision(followed)
    }));
  } catch {
    return [];
  }
}

// A followed function is changed when the module that declares it evaluated again (a forwarder stays the same function), or is another one
function isFollowedChanged({ part, before }: {
  readonly part: Part;
  readonly before: readonly FollowedSnapshot[];
}) {
  const now = followedOf(part);
  return now.length !== before.length || now.some(({ followed, revision }, i) => followed !== before[i]?.followed || revision !== before[i]?.revision);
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
    return false;
  }

  group.pending.set(name, reason);
  group.say(`part ${name} is pending (${reason}): run it with \`winui part ${name}\` or start the app again`);
  return true;
}

function markPendingPart({ group, part, isRunning, isChanged }: {
  readonly group: PartGroup;
  readonly part: Part;
  readonly isRunning: boolean;
  readonly isChanged: boolean;
}) {
  return markPending({
    group,
    name: part.name,
    reason: pendingReason({
      isRunning,
      isChanged
    })
  });
}

function isPartChanged({ part, running, forced, changedModules }: {
  readonly part: Part;
  readonly running: RunningPart | undefined;
  readonly forced: string | undefined;
  readonly changedModules: ReadonlySet<string>;
}) {
  if (running === undefined) {
    return false;
  }

  const module = partModule(part);
  const isModuleSaved = module !== undefined && changedModules.has(module);
  return part.name === forced || isModuleSaved || wiringSignature(part) !== running.signature
    || isFollowedChanged({
      part,
      before: running.followed
    });
}

// Plans one part: it restarts, is marked pending (an ASKED one), or is left alone
function planPart({ group, part, mayRun, forced, changedModules, plan }: {
  readonly group: PartGroup;
  readonly part: Part;
  readonly changedModules: ReadonlySet<string>;
  readonly mayRun: (name: string) => boolean;
  readonly forced: string | undefined;
  readonly plan: {
    readonly stops: Set<string>;
    readonly starts: Set<string>;
    readonly pended: Set<string>;
  };
}) {
  const running = group.running.get(part.name);
  const isUsingRestarted = (part.uses ?? []).some(use => plan.starts.has(use));
  const isChanged = isPartChanged({
    part,
    running,
    forced,
    changedModules
  });
  const isAffected = running === undefined || isChanged || isUsingRestarted;
  if (!isAffected) {
    group.pending.delete(part.name);
    return;
  }

  if (!isAllowed({
    part,
    mayRun
  })) {
    const isNewlyPending = markPendingPart({
      group,
      part,
      isRunning: running !== undefined,
      isChanged
    });
    if (isNewlyPending) {
      plan.pended.add(part.name);
    }

    return;
  }

  plan.starts.add(part.name);

  if (running !== undefined) {
    plan.stops.add(part.name);
  }
}

// A part restarts when its wiring changed or a part it uses restarts; an ASKED
// one is only marked pending, and the parts that use it keep running as they are
// `pended` holds the parts this save made pending; one that waited before it is not counted again
function planOf({ group, parts, mayRun, forced, changedModules }: {
  readonly group: PartGroup;
  readonly changedModules: ReadonlySet<string>;
  readonly parts: readonly Part[];
  readonly mayRun: (name: string) => boolean;
  readonly forced: string | undefined;
}) {
  const names = new Set(parts.map(part => part.name));
  const stops = new Set([...group.running.keys()].filter(name => !names.has(name)));
  const starts = new Set<string>();
  const pended = new Set<string>();
  for (const name of stops) {
    group.pending.delete(name);
    group.carried.delete(name);
  }

  for (const part of parts) {
    planPart({
      group,
      part,
      mayRun,
      forced,
      changedModules,
      plan: {
        stops,
        starts,
        pended
      }
    });
  }

  return {
    stops,
    starts,
    pended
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

    const isStarted = await tryStart({
      group,
      part,
      signature: wiringSignature(part)
    });
    if (isStarted) {
      continue;
    }

    // A part whose new start throws stays up on the last definition that worked, and is tried again at the next save
    const worked = group.lastWorking.get(part.name);
    if (worked === undefined || worked === part) {
      continue;
    }

    const isRestored = await tryStart({
      group,
      part: worked,
      signature: ""
    });
    if (isRestored) {
      group.say(`part ${part.name} runs its last working definition again; save to try the new one`);
    }
  }
}

async function tryStart({ group, part, signature }: {
  readonly group: PartGroup;
  readonly part: Part;
  readonly signature: string;
}) {
  try {
    const value = await startPart({
      group,
      part
    });
    group.running.set(part.name, {
      part,
      value,
      signature,
      followed: followedOf(part)
    });
    group.lastWorking.set(part.name, part);
    group.pending.delete(part.name);
    group.say(`part ${part.name} started`);
    return true;
  } catch (error) {
    group.say(`part ${part.name} threw while it started: ${messageOf(error)}`);
    return false;
  }
}

async function reconcile({ group, mayRun, forced, changedModules = new Set() }: {
  readonly group: PartGroup;
  readonly changedModules?: ReadonlySet<string>;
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

  const { stops, starts, pended } = planOf({
    group,
    parts,
    mayRun,
    forced,
    changedModules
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
  return {
    restarted: starts.size,
    pended: pended.size
  };
}

function enqueue({ group, task }: {
  readonly group: PartGroup;
  readonly task: () => Promise<unknown>;
}) {
  // Once the app quits, every part is stopped for good: a save or `winui part` starts none again
  async function runUnlessQuitting() {
    const isQuitting = partsRegistry().quitting !== undefined;
    if (!isQuitting) {
      await task();
    }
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
function syncParts({ group, report }: {
  readonly group: PartGroup;
  readonly report: DevSwapReport;
}) {
  const changedModules = new Set(report.modules.map(comparableModule));
  return enqueue({
    group,
    async task() {
      const outcome = await reconcile({
        group,
        mayRun: () => false,
        changedModules
      });
      // A part that went pending already said what is left to do: it is asked for, and its start runs the new code
      const isUnapplied = outcome?.restarted === 0 && outcome.pended === 0 && report.modules.length > 0 && group.running.size > 0;
      if (isUnapplied) {
        group.say(
          `swapped ${report.modules.length} module(s); no part of ${group.name} restarted, so a new top-level statement `
          + `in a module a part calls has not run: save the file of the part (${[...group.running.keys()].join(", ")}) `
          + "or start the app again"
        );
      }
    }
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
  group.unwatch = onDevSwap(report => {
    void syncParts({
      group,
      report
    });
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
 * Runs a part, once, pending or not: stops it when it runs, starts it with
 * what its `stop` returned, and restarts the parts that use it.
 *
 * @param name - The part's name, from `listParts`.
 * @returns Whether it was pending; `UNKNOWN` when no part has the name.
 */
export async function runNamedPart(name: string) {
  const groups = [...partsRegistry().groups.values()];
  const pendingGroup = groups.find(candidate => candidate.pending.has(name));
  const group = pendingGroup ?? groups.find(candidate => candidate.definitions().some(part => part.name === name));
  if (group === undefined) {
    return PendingPartOutcome.UNKNOWN;
  }

  await enqueue({
    group,
    task: () => reconcile({
      group,
      mayRun: asked => asked === name,
      forced: name
    })
  });
  return pendingGroup === undefined ? PendingPartOutcome.RAN_NOT_PENDING : PendingPartOutcome.RAN;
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
