import type { StateSource, SvelteInternals } from "./internals.ts";

/** A source given to a new version, with the value it had. */
export interface HandedSource {
  readonly source: StateSource;
  readonly value: unknown;
}

/** Whether what a state is kept as is a source. */
export function isSource(value: unknown): value is StateSource {
  return typeof value === "object" && value !== null;
}

/** The sources with the values they have now. */
export function noteValues(handed: readonly HandedSource[]) {
  return handed.map(({ source }) => ({
    source,
    value: source.v
  } satisfies HandedSource));
}

/**
 * Gives sources the values they were noted with, the last noted first.
 *
 * @param options - The Svelte runtime, and the sources with their values.
 */
export function restoreValues({ svelte, handed }: {
  readonly svelte: SvelteInternals;
  readonly handed: readonly HandedSource[];
}) {
  svelte.untrack(() => {
    for (const { source, value } of handed.toReversed()) {
      if (source.v !== value) {
        svelte.set(source, value);
      }
    }
  });
}
