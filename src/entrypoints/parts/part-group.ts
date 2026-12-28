import type { FollowedFunction, Part } from "./define-part.ts";
import { realmSlot } from "#src/runtime/realm-slot.js";

/** A function a part follows, as it was when the part started. */
export interface FollowedSnapshot {
  readonly followed: FollowedFunction;
  /** How often the module of the function had evaluated (`functionRevision`). */
  readonly revision: number;
}

/** A part that is running, with the value its `start` returned. */
export interface RunningPart {
  readonly part: Part;
  readonly value: unknown;
  /** The wiring signature of the part when it started; empty in a build, which never compares. */
  readonly signature: string;
  /** The functions `follows` named when the part started, with how often their modules had evaluated; empty in a build. */
  readonly followed: readonly FollowedSnapshot[];
}

/** The parts one `runParts` call runs, and what the dev sync needs to know about them. */
export interface PartGroup {
  readonly name: string;
  readonly args: readonly string[];
  readonly isDev: boolean;
  /** Read again at every sync, so that it returns the parts of the newest version of the code. */
  definitions: () => readonly Part[];
  /** In the order the parts started. */
  readonly running: Map<string, RunningPart>;
  /** What the last `stop` of a part returned, until its next `start` takes it as `previous`. */
  readonly carried: Map<string, unknown>;
  /** The last definition of each part that started, to start again when a newer one throws. */
  readonly lastWorking: Map<string, Part>;
  /** The parts only a person may start (or restart), with why. */
  readonly pending: Map<string, string>;
  /** Syncs run one at a time: each waits for this. */
  queue: Promise<void>;
  /** Removes the swap listener of the group. */
  unwatch?: () => void;
  /** Where a line about a part goes. */
  say: (line: string) => void;
}

interface PartsRegistry {
  readonly groups: Map<string, PartGroup>;
  /** The signature of each background's `main`, from the first evaluation of its entry. */
  readonly mains: Map<string, string>;
  /** Set once the app has begun to quit: every part is stopped by then. */
  quitting?: Promise<void>;
  /** Whether the signals and the end of the application stop the parts. */
  isQuitWired?: boolean;
  /** Whether this process serves `winui part`. */
  isServingControl?: boolean;
}

function isRegistry(value: unknown): value is PartsRegistry {
  return typeof value === "object" && value !== null && "groups" in value && value.groups instanceof Map && "mains" in value;
}

/**
 * The groups of this realm. They live in a `globalThis` slot, so a module the
 * hot swap evaluated again reaches the parts that already run.
 *
 * @returns The registry; created on first use.
 */
export function partsRegistry() {
  return realmSlot({
    key: Symbol.for("winui-svelte.parts"),
    isValue: isRegistry,
    create: () => ({
      groups: new Map(),
      mains: new Map()
    })
  });
}
