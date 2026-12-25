import type { ChangeFailure, createOpenChange } from "./open-change.ts";
import { errorOf } from "#src/vite/compile/diagnostics.js";
import type { ModuleChanges } from "#src/vite/dev/live/revalidate.js";
import { inOneGo } from "#src/vite/dev/swap/one-go.js";
import { isInPackage, isPackageCode } from "#src/vite/dev/swap/recovery.js";
import type { SwapResult } from "#src/vite/dev/swap/state/swap-result.js";
import { SwapResultKind } from "#src/vite/dev/swap/state/swap-result.js";
import type { SwappingModuleRunner } from "#src/vite/hot-swap/swapping-runner.js";
import type { UpdatePayload } from "vite";

/** How a change ended: its result, and what the package's part of it failed with, when all of it was taken back. */
export interface ChangeOutcome {
  readonly result: SwapResult;
  readonly undoneBy?: Error;
  /** Present when the change was applied but left undoable (`isDeferred`): the caller keeps it or takes it back. */
  readonly settle?: ChangeSettle;
}

/** What a change that was left undoable ends with. */
export interface ChangeSettle {
  commit(): void;
  undo(): Promise<void>;
}

/** What `applyChange` takes. */
export interface ChangeOptions {
  readonly runner: SwappingModuleRunner;
  readonly changes: ModuleChanges;
  /** Where the updates' failures are gathered. */
  readonly open: ReturnType<typeof createOpenChange>;
  /** Applies a hot update, and resolves once every handler ran. */
  readonly update: (payload: UpdatePayload) => Promise<void>;
  /** Leaves the change undoable once it applied, for the caller to keep (`settle.commit`) or take back (`settle.undo`) with the other threads' changes. */
  readonly isDeferred?: boolean;
  /** Told of each app module that could not evaluate again and keeps its code. */
  readonly onKept: (kept: {
    readonly url: string;
    readonly failure: unknown;
  }) => void;
}

// A swapped component mounts in an effect, which runs before the thread's next turn
function settled() {
  return new Promise(resolve => setImmediate(resolve));
}

function updateOf(urls: readonly string[]) {
  const timestamp = Date.now();
  return {
    type: "update",
    updates: urls.map(url => ({
      type: "js-update",
      path: url,
      acceptedPath: url,
      timestamp
    }))
  } satisfies UpdatePayload;
}

/** The outcome of a change that applied whole. */
export function outcomeOf(kind: typeof SwapResultKind.APPLIED | typeof SwapResultKind.RESET) {
  const outcome: ChangeOutcome = {
    result: {
      kind
    }
  };
  return outcome;
}

function withSettle({ result, settle }: {
  readonly result: SwapResult;
  readonly settle: ChangeSettle | undefined;
}) {
  const outcome: ChangeOutcome = settle === undefined ? { result } : {
    result,
    settle
  };
  return outcome;
}

// An app module that did not evaluate keeps its code; a mount that failed may be the package's doing, unless a save in flight may be the cause
function blockingFailure({ failures, modules }: {
  readonly failures: readonly ChangeFailure[];
  readonly modules: SwappingModuleRunner["evaluatedModules"];
}) {
  return failures.find(({ file, isAmbiguous }) => {
    if (file === undefined) {
      return isAmbiguous !== true;
    }

    return [...modules.getModulesByFile(file.replaceAll("\\", "/")) ?? []].some(isInPackage);
  });
}

function undone(error: Error) {
  return {
    result: {
      kind: SwapResultKind.FAILED,
      reason: error.message
    },
    undoneBy: error
  } satisfies ChangeOutcome;
}

/**
 * Applies what the server answers differently as one change: the package's own
 * code first, all of it or none, then the modules that evaluate again in
 * place, then those that take their own updates (a component keeps its HMR).
 * The change can be taken back until the components have mounted: when one of
 * the package's does not, every module goes back to the code it had, so that
 * no new component runs on the older runtime or the reverse. An app module
 * that fails keeps its own code, and the rest go on.
 */
export async function applyChange({ runner, changes, open, update, onKept, isDeferred = false }: ChangeOptions) {
  const modules = runner.evaluatedModules;
  const nodes = changes.urls.flatMap(url => modules.getModuleByUrl(url) ?? []);
  const packageCode = nodes.filter(isPackageCode).map(node => node.url);
  const remaining = nodes.filter(node => !isPackageCode(node));
  const accepting = remaining.filter(node => runner.hmrClient?.hotModulesMap.has(node.url) === true);
  const hasPackage = nodes.some(isInPackage);
  const set = await inOneGo({
    runner,
    targets: packageCode,
    isWhole: true,
    run: () => runner.evaluateAllOrNone({
      urls: packageCode,
      changes
    })
  });
  if (set.failure !== undefined) {
    return undone(errorOf(set.failure));
  }

  let keptCount = 0;
  for (const { url } of remaining.filter(node => !accepting.includes(node))) {
    const failure = await runner.evaluateAgain(url);
    if (failure !== undefined) {
      keptCount += 1;
      onKept({
        url,
        failure
      });
    }
  }

  const accepted = accepting.map(node => node.url);
  if (accepted.length > 0) {
    // No file changed in the server's eyes, so it asks for no new evaluation by itself.
    for (const node of accepting) {
      modules.invalidateModule(node);
    }

    await update(updateOf(accepted));
    await settled();
  }

  const failures = open.failures();
  const blocking = hasPackage ? blockingFailure({
    failures,
    modules
  }) : undefined;
  if (blocking !== undefined) {
    await set.undo(accepted);
    return undone(blocking.error);
  }

  const settle = isDeferred ? {
    commit: () => set.commit(),
    undo: () => set.undo(accepted)
  } satisfies ChangeSettle : undefined;
  if (settle === undefined) {
    set.commit();
  }

  const reason = keptCount > 0 ? `${keptCount} module(s) kept the code they had` : failures[0]?.error.message;
  const isFailed = reason !== undefined;
  const result = isFailed ? {
    kind: SwapResultKind.FAILED,
    reason
  } satisfies SwapResult : outcomeOf(accepted.length > 0 ? SwapResultKind.APPLIED : SwapResultKind.RESET).result;
  return withSettle({
    result,
    settle
  });
}
