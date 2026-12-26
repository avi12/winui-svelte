import type { HeldPackage } from "#src/vite/dev/live/dependencies/swap-policy.js";
import type { SwapResult } from "./swap-result.ts";
import { SwapResultKind } from "./swap-result.ts";

/** Where the dev server is in applying an edit. */
export const SwapPhase = {
  IDLE: "idle",
  SETTLING: "settling",
  APPLYING: "applying",
  APPLIED: "applied",
  FAILED: "failed",
  /** An install replaced packages that the running threads go on with (`reloadState.held` names them). */
  HELD: "held"
} as const;
/** One of the `SwapPhase` values. */
export type SwapPhase = typeof SwapPhase[keyof typeof SwapPhase];

/** The phase, and whether an edit arrived while a swap was applying. */
export interface SwapState {
  readonly phase: SwapPhase;
  readonly isDirty: boolean;
}

/** What moves the state. */
export const SwapEventKind = {
  CHANGED: "changed",
  SETTLED: "settled",
  STARTED: "started",
  FINISHED: "finished",
  HELD: "held"
} as const;

/** An event the swap state reacts to; `finished` carries how the swap ended, `held` the packages that wait for the app's next start. */
export type SwapEvent =
  | { readonly kind: typeof SwapEventKind.CHANGED }
  | { readonly kind: typeof SwapEventKind.SETTLED }
  | { readonly kind: typeof SwapEventKind.STARTED }
  | {
     readonly kind: typeof SwapEventKind.FINISHED;
     readonly result: SwapResult 
  }
  | {
    readonly kind: typeof SwapEventKind.HELD;
    readonly packages: readonly HeldPackage[];
  };

/** The state before any edit. */
export const INITIAL_SWAP_STATE: SwapState = {
  phase: SwapPhase.IDLE,
  isDirty: false
};

// A swap in flight says itself how it ended, and one that failed stays the news
function heldState({ state, isHeld }: {
  readonly state: SwapState;
  readonly isHeld: boolean;
}) {
  const isNews = state.phase !== SwapPhase.APPLYING && state.phase !== SwapPhase.FAILED;
  if (!isNews) {
    return state;
  }

  return isHeld ? {
    phase: SwapPhase.HELD,
    isDirty: false
  } : INITIAL_SWAP_STATE;
}

/** The pure transition: an edit during `applying` is remembered and settles again once it finishes. */
export function nextSwapState({ state, event }: {
  readonly state: SwapState;
  readonly event: SwapEvent;
}) {
  const isApplying = state.phase === SwapPhase.APPLYING;
  if (event.kind === SwapEventKind.CHANGED) {
    return isApplying ? {
       phase: SwapPhase.APPLYING,
       isDirty: true 
    } : {
       phase: SwapPhase.SETTLING,
       isDirty: false 
    };
  }

  if (event.kind === SwapEventKind.SETTLED) {
    return state.phase === SwapPhase.SETTLING ? INITIAL_SWAP_STATE : state;
  }

  if (event.kind === SwapEventKind.STARTED) {
    return isApplying ? state : {
       phase: SwapPhase.APPLYING,
       isDirty: false 
    };
  }

  if (event.kind === SwapEventKind.HELD) {
    return heldState({
      state,
      isHeld: event.packages.length > 0
    });
  }

  if (!isApplying) {
    return state;
  }

  if (state.isDirty) {
    return {
       phase: SwapPhase.SETTLING,
       isDirty: false 
    };
  }

  const isFailed = event.result.kind === SwapResultKind.FAILED;
  return {
     phase: isFailed ? SwapPhase.FAILED : SwapPhase.APPLIED,
     isDirty: false 
  };
}
