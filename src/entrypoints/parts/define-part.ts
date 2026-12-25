/** When the dev server may run a part again, and when only a person may. */
export const PartRerun = {
  /** A save that changes the part's wiring stops it and starts it again. */
  AUTO: "auto",
  /** Only a person runs it again (`winui part <name>`): a migration, an instance claim. */
  ASKED: "asked"
} as const;

/** When a part may run again. */
export type PartRerun = typeof PartRerun[keyof typeof PartRerun];

/** What `start` receives. */
export interface PartStartContext {
  /** The values of the parts named in `uses`, by name. */
  readonly uses: Readonly<Record<string, unknown>>;
  /** What `stop` of the earlier run returned; `undefined` at the first start. Check its shape: an older version of the code made it. */
  readonly previous: unknown;
  /** The command-line arguments of the process. */
  readonly args: readonly string[];
  /** Whether the app runs under `winui dev`. */
  readonly isDev: boolean;
}

/** One piece of the app that is built once at start and can be replaced while the app runs. */
export interface Part {
  readonly kind: "part";
  /** Unique in its group; other parts name it in `uses`. */
  readonly name: string;
  /** The parts this one reads, started before it and started again with it. */
  readonly uses?: readonly string[];
  /** `PartRerun.AUTO` when left out. */
  readonly rerun?: PartRerun;
  /** Builds and returns the part's value. It must work with `previous` undefined. */
  start(context: PartStartContext): unknown;
  /** Undoes everything `start` did, waits until it is released, and may return the state for the next `start`. */
  stop?(value: unknown): unknown;
}

/**
 * Declares a part of the app: something built once at start, such as a
 * database handle, a pipe server, a tray or a timer.
 *
 * @example
 * definePart({ name: "storage", start: () => openDatabase(), stop: database => database.close() });
 * @param options - The part's name, the parts it uses and its `start` and `stop`.
 * @returns The declaration `runParts` reads.
 */
export function definePart(options: Omit<Part, "kind">) {
  return {
    ...options,
    kind: "part"
  } satisfies Part;
}
