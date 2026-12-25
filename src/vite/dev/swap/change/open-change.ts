import type { SwapResult } from "#src/vite/dev/swap/state/swap-result.js";
import { SwapResultKind } from "#src/vite/dev/swap/state/swap-result.js";

/** Something that failed while a change was applied: a module's evaluation, or a mount (which names no file). */
interface ChangeFailure {
  readonly file?: string;
  readonly error: Error;
}

/**
 * The change a thread is applying as one (`apply-change.ts`), from its first
 * module until its components have settled. What happens meanwhile is
 * gathered here rather than reported, since the change may yet be undone.
 */
export function createOpenChange() {
  let failures: ChangeFailure[] | null = null;
  return {
    get isOpen() {
      return failures !== null;
    },
    open() {
      failures = [];
    },
    /** Notes a failure, if a change is open. */
    fail(failure: ChangeFailure) {
      failures?.push(failure);
    },
    /** Takes a result an update reported; returns whether a change was open to take it. */
    takeResult(result: SwapResult) {
      if (failures === null) {
        return false;
      }

      const isUnheard = result.kind === SwapResultKind.FAILED && failures.length === 0;
      if (isUnheard) {
        failures.push({ error: new Error(result.reason) });
      }

      return true;
    },
    failures: () => [...failures ?? []],
    close() {
      failures = null;
    }
  };
}
