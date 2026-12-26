import { PartStopReason } from "./define-part.ts";
import type { PartGroup } from "./part-group.ts";
import { partsRegistry } from "./part-group.ts";
import { stopPart } from "./part-lifecycle.ts";
import { onTeardown } from "#src/window/host/teardown.js";
import { isMainThread } from "node:worker_threads";

/** How long one part's `stop` may take when the app quits. */
const QUIT_LIMIT_MILLISECONDS = 5000;

const MILLISECONDS_PER_SECOND = 1000;
const STOP_SIGNALS = ["SIGINT", "SIGTERM", "SIGBREAK"] as const;

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

// Resolves true when `promise` settled before the limit
function settlesWithin({ promise, limitMilliseconds }: {
  readonly promise: Promise<unknown>;
  readonly limitMilliseconds: number;
}) {
  const limit = Promise.withResolvers<boolean>();
  const timer = setTimeout(() => limit.resolve(false), limitMilliseconds);
  timer.unref();
  const settled = promise.then(() => true, () => true);
  return Promise.race([settled, limit.promise]).finally(() => clearTimeout(timer));
}

async function quitGroup({ group, limitMilliseconds }: {
  readonly group: PartGroup;
  readonly limitMilliseconds: number;
}) {
  group.unwatch?.();
  // A sync that is running is let finish, but not for longer than a stop may take
  await settlesWithin({
    promise: group.queue,
    limitMilliseconds
  });
  for (const name of [...group.running.keys()].reverse()) {
    const stopping = stopPart({
      group,
      name,
      reason: PartStopReason.QUIT
    });
    const isStopped = await settlesWithin({
      promise: stopping,
      limitMilliseconds
    });
    if (!isStopped) {
      group.say(`part ${name} did not stop in ${limitMilliseconds / MILLISECONDS_PER_SECOND} seconds; the app quits without it`);
      continue;
    }

    await stopping.catch((error: unknown) => group.say(`part ${name} threw while it stopped: ${messageOf(error)}`));
  }
}

/**
 * Stops every running part, the last started first, with the reason `quit`.
 * A part whose `stop` takes longer than the limit is left and reported. Once
 * per process: a second call returns the first one's promise.
 *
 * @param options - How long each `stop` may take.
 * @returns Resolves when every part has stopped or run out of time.
 */
export function quitParts({ limitMilliseconds = QUIT_LIMIT_MILLISECONDS }: {
  readonly limitMilliseconds?: number;
} = {}) {
  const registry = partsRegistry();
  registry.quitting ??= (async () => {
    for (const group of [...registry.groups.values()].reverse()) {
      await quitGroup({
        group,
        limitMilliseconds
      });
    }
  })();
  return registry.quitting;
}

function quitOnSignal(signal: (typeof STOP_SIGNALS)[number]) {
  async function handle() {
    await quitParts();
    for (const name of STOP_SIGNALS) {
      process.off(name, handlers[name]);
    }

    // The signal ends the process as it would have without the handler, unless the app has handlers of its own
    const isOurs = process.listenerCount(signal) === 0;
    if (isOurs) {
      process.kill(process.pid, signal);
    }
  }

  return () => {
    handle().catch(() => undefined);
  };
}

const handlers = {
  SIGINT: quitOnSignal("SIGINT"),
  SIGTERM: quitOnSignal("SIGTERM"),
  SIGBREAK: quitOnSignal("SIGBREAK")
};

/**
 * Has the parts stop with the reason `quit` when the process is asked to end
 * (Ctrl+C, a termination signal) and when the window's application ends.
 * Once per process.
 */
export function stopPartsWhenAppQuits() {
  const registry = partsRegistry();
  if (registry.isQuitWired === true) {
    return;
  }

  registry.isQuitWired = true;
  onTeardown(() => {
    quitParts().catch(() => undefined);
  });

  if (!isMainThread) {
    return;
  }

  for (const name of STOP_SIGNALS) {
    process.once(name, handlers[name]);
  }
}
