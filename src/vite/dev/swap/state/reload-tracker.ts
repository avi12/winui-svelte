import type { HeldPackage } from "#src/vite/dev/live/dependencies/swap-policy.js";
import type { SwapRestartReason, SwapResult } from "./swap-result.ts";
import { SwapResultKind } from "./swap-result.ts";
import type { SwapEvent, SwapState } from "./swap-state.ts";
import { INITIAL_SWAP_STATE, nextSwapState, SwapEventKind, SwapPhase } from "./swap-state.ts";

/** What the dev server exposes for tests and editors; one object whose fields follow the swaps. */
export interface ReloadState {
  readonly phase: SwapPhase;
  /** The reason of the last failed swap, until a swap applies. */
  readonly lastError: string | undefined;
  /** What cannot swap live and waits for the app to be reloaded. */
  readonly pendingRestarts: ReadonlySet<SwapRestartReason>;
  /** The packages that go on in the version the run began with, though an install replaced them. */
  readonly held: readonly HeldPackage[];
}

interface MutableReloadState {
  phase: SwapPhase;
  lastError: string | undefined;
  readonly pendingRestarts: Set<SwapRestartReason>;
  held: readonly HeldPackage[];
}

const SETTLED_PHASES: ReadonlySet<SwapPhase> = new Set([SwapPhase.IDLE, SwapPhase.APPLIED, SwapPhase.FAILED, SwapPhase.HELD]);

/** Folds the swap events into `reloadState` and lets a caller wait for the swap in flight. */
export function createReloadTracker() {
  let state: SwapState = INITIAL_SWAP_STATE;
  const reloadState: MutableReloadState = {
    phase: state.phase,
    lastError: undefined,
    pendingRestarts: new Set(),
    held: []
  };
  const view: ReloadState = reloadState;
  let waiters: (() => void)[] = [];

  function record(result: SwapResult) {
    if (result.kind === SwapResultKind.FAILED) {
      reloadState.lastError = result.reason;
      return;
    }

    if (result.kind === SwapResultKind.RESTART) {
      reloadState.pendingRestarts.add(result.reason);
      return;
    }

    reloadState.lastError = undefined;
  }

  return {
    reloadState: view,
    dispatch(event: SwapEvent) {
      state = nextSwapState({
        state,
        event
      });
      reloadState.phase = state.phase;

      if (event.kind === SwapEventKind.FINISHED) {
        record(event.result);
      }

      if (event.kind === SwapEventKind.HELD) {
        reloadState.held = event.packages;
      }

      if (!SETTLED_PHASES.has(state.phase)) {
        return;
      }

      const ready = waiters;
      waiters = [];
      for (const resolve of ready) {
        resolve();
      }
    },
    /** Resolves once no edit is settling or applying; at once when none is. */
    awaitSwap() {
      if (SETTLED_PHASES.has(state.phase)) {
        return Promise.resolve();
      }

      return new Promise<void>(resolve => {
        waiters.push(resolve);
      });
    }
  };
}
