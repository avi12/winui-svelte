import { fillClosureSlot } from "./closure-slot.ts";
import { onDevSwap } from "./swap-report.ts";

/**
 * Notes the module a closure was made by, so code handed such a closure (an
 * attachment's handler) can be made again when that module swaps; called by
 * the closures runtime, under the dev server only.
 *
 * @param origin - The closure and its module's file.
 */
export function recordClosureOrigin({ closure, file }: {
  readonly closure: object;
  readonly file: string;
}) {
  const { origins } = fillClosureSlot({
    origins: new WeakMap(),
    onSwap: listener => onDevSwap(report => listener(report.modules))
  });
  origins.set(closure, file);
}
