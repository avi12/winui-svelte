import { rememberPartModule } from "./part-module.ts";

/** When the dev server may run a part again, and when only a person may. */
export const PartRerun = {
  /** A save that changes the part's wiring stops it and starts it again. */
  AUTO: "auto",
  /** No save runs it again, only the app's next start: a migration, an instance claim. */
  ASKED: "asked"
} as const;

/** When a part may run again. */
export type PartRerun = typeof PartRerun[keyof typeof PartRerun];

/** Why a part is stopped, so that `stop` can hand a live child over only when it comes back. */
export const PartStopReason = {
  /** A save or `winui part` stops it to start it again: a child it owns may be handed over through the returned state. */
  RESTART: "restart",
  /** A save removed it from the list: nothing will start it again. */
  REMOVED: "removed",
  /** The app quits (the window closed, a signal, the dev run ended): release everything. */
  QUIT: "quit"
} as const;

/** Why a part is stopped. */
export type PartStopReason = typeof PartStopReason[keyof typeof PartStopReason];

/** What `stop` receives besides the value. */
export interface PartStopContext {
  /** Why it stops. */
  readonly reason: PartStopReason;
}

/** A function of the app that a part calls, as `follows` names it. */
export type FollowedFunction = (...args: never[]) => unknown;

type UsedValues = Readonly<Record<string, unknown>>;

/** What `start` receives. Name the values it uses as `PartStartContext<{ storage: Database }>`. */
export interface PartStartContext<TUses extends UsedValues = UsedValues> {
  /** The values of the parts named in `uses`, by name. */
  readonly uses: TUses;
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
  /**
   * The functions this part calls from other modules, such as `migrate` for a
   * part that runs migrations. The part restarts (or, when asked, goes
   * pending) when a save evaluates the module that declares one of them
   * again, though the part's own text did not change. Read at every save,
   * so name the imports themselves: `follows: () => [migrate]`.
   */
  follows?(): readonly FollowedFunction[];
  /** `PartRerun.AUTO` when left out. */
  readonly rerun?: PartRerun;
  /** Builds and returns the part's value. It must work with `previous` undefined. */
  start(context: PartStartContext): unknown;
  /** Undoes everything `start` did, waits until it is released, and may return the state for the next `start`. */
  stop?(value: unknown, context: PartStopContext): unknown;
}

/** What `definePart` takes: a part whose `stop` receives what its `start` made. */
export interface PartOptions<TValue, TUses extends UsedValues> extends Omit<Part, "kind" | "start" | "stop"> {
  /** Builds and returns the part's value. It must work with `previous` undefined. */
  start(context: PartStartContext<TUses>): TValue;
  /** Undoes everything `start` did, waits until it is released, and may return the state for the next `start`. */
  stop?(value: Awaited<TValue>, context: PartStopContext): unknown;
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
export function definePart<TValue, TUses extends UsedValues = UsedValues>(options: PartOptions<TValue, TUses>) {
  const part: Part = {
    ...options,
    kind: "part"
  };
  if (__WINUI_DEV__) {
    rememberPartModule(part);
  }

  return part;
}
