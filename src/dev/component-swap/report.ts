import { noteComponentState } from "#src/dev/runtime/swap-report.js";
import type { ComponentRecord } from "./records.ts";
import path from "node:path";

/**
 * Tells the swap report what a swap kept, once for each component file,
 * however many instances of it (the rows of a list) there are.
 *
 * @param options - The versions that took the state of one before, and the live components that moved, whose state never stopped.
 */
export function reportStates({ swapped, moved }: {
  readonly swapped: readonly ComponentRecord[];
  readonly moved: readonly ComponentRecord[];
}) {
  const live = new Set(moved);
  for (const [file, instances] of Map.groupBy([...swapped, ...moved], record => record.file)) {
    const kept = instances.flatMap(instance => [...instance.states.values()].flat().filter(({ isKept }) => isKept || live.has(instance)));
    const startedOver = new Map(instances.flatMap(instance => [...instance.startedOver]));
    noteComponentState({
      component: path.basename(file),
      kept: kept.length,
      startedOver: [...startedOver].map(([name, reason]) => ({
        name,
        reason
      }))
    });
  }
}
