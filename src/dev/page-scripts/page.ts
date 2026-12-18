import type { PageScriptResult } from "./protocol.ts";
import { PAGE_SCRIPTS_KEY, PageScriptOutcome } from "./protocol.ts";

// The page's side of a swappable page script. It runs in a WebView2 page (no
// Node), so it imports nothing but the shared protocol.

/** What a page script keeps across a swap: its parts, by name. */
export type Handover = ReadonlyMap<string, unknown>;

/** How the script gets one of its parts. */
export interface PagePart<T> {
  /** Whether a part the earlier version kept still fits this one (a plain check of its shape). */
  readonly isValid: (value: unknown) => value is T;

  /** Makes the part when there is none to adopt, or the adopted one failed `isValid`. */
  readonly create: () => T;
}

/** What `start` is given. */
export interface PageScriptContext {
  /**
   * Gets a part: the earlier version's when it passes its guard, otherwise a
   * new one (a failed part is logged by name, never dropped).
   */
  readonly part: <T>(name: string, spec: PagePart<T>) => T;
}

/** What a started script returns. */
export interface PageScriptRunning {
  /** Removes the listeners and timers the script registered; the parts stay alive for the next version. */
  readonly stop?: () => void;
}

/** How a script is declared. */
export interface PageScriptOptions {
  readonly name: string;

  /**
   * Starts the script: gets its parts with `part` and registers its listeners.
   * The next version runs it again with the handover of this one, so a
   * listener is registered here, never kept from before.
   */
  readonly start: (context: PageScriptContext) => PageScriptRunning | undefined;
}

interface Instance {
  /** Stops the script and hands its parts over. */
  dispose(): Handover;

  /** Starts the script again from a handover (the new version threw, so this one runs on). */
  adopt(handover: Handover): void;
}

interface Slot {
  readonly instances: Map<string, Instance>;
  readonly results: Map<string, PageScriptResult>;
}

function isSlot(value: unknown): value is Slot {
  return typeof value === "object" && value !== null && "instances" in value && "results" in value;
}

function slotOfPage() {
  const key = Symbol.for(PAGE_SCRIPTS_KEY);
  const existing: unknown = Object.getOwnPropertyDescriptor(globalThis, key)?.value;
  if (isSlot(existing)) {
    return existing;
  }

  const created: Slot = {
    instances: new Map(),
    results: new Map()
  };
  Object.defineProperty(globalThis, key, { value: created });
  return created;
}

function instanceOf({ name, start }: PageScriptOptions) {
  let parts = new Map<string, unknown>();
  let stop: (() => void) | undefined;
  let rebuilt: string[] = [];

  function adopt(handover: Handover) {
    parts = new Map();
    rebuilt = [];
    const context: PageScriptContext = {
      part<T>(partName: string, spec: PagePart<T>) {
        const earlier = handover.get(partName);
        const isAdopted = handover.has(partName) && spec.isValid(earlier);
        if (isAdopted) {
          parts.set(partName, earlier);
          return earlier;
        }

        if (handover.has(partName)) {
          rebuilt.push(partName);
          console.warn(`page script ${name}: the part "${partName}" failed its check, so it is made again`);
        }

        const created = spec.create();
        parts.set(partName, created);
        return created;
      }
    };
    stop = start(context)?.stop;
  }

  return {
    adopt,
    dispose() {
      stop?.();
      stop = undefined;
      return parts;
    },
    rebuiltParts: () => rebuilt
  };
}

/**
 * Declares a page script that a dev run can swap live: when its built file
 * changes, the earlier version's `dispose()` stops it and hands its parts
 * over, and this version adopts them (`adopt(handover)`), so a socket, a store
 * or a DOM node survives the edit. A part that fails its guard is logged by
 * name and made again; a version that throws is undone, and the earlier one
 * runs again. The outcome is left for the dev run to read and log.
 *
 * ```ts
 * definePageScript({
 *   name: "overlay",
 *   start({ part }) {
 *     const socket = part("socket", { isValid: isSocket, create: () => new WebSocket(url) });
 *     const onKey = (event: KeyboardEvent) => socket.send(event.key);
 *     addEventListener("keydown", onKey);
 *     return { stop: () => removeEventListener("keydown", onKey) };
 *   }
 * });
 * ```
 *
 * @param options - The script's name and its `start`.
 */
export function definePageScript(options: PageScriptOptions) {
  const { name } = options;
  const slot = slotOfPage();
  const previous = slot.instances.get(name);
  const instance = instanceOf(options);
  const handover = previous?.dispose() ?? new Map<string, unknown>();
  try {
    instance.adopt(handover);
  } catch (error) {
    instance.dispose();
    previous?.adopt(handover);
    slot.results.set(name, {
      name,
      outcome: PageScriptOutcome.ROLLED_BACK,
      rebuilt: [],
      error: error instanceof Error ? error.message : String(error)
    });
    return;
  }

  slot.instances.set(name, instance);
  slot.results.set(name, {
    name,
    outcome: previous === undefined ? PageScriptOutcome.STARTED : PageScriptOutcome.SWAPPED,
    rebuilt: instance.rebuiltParts()
  });
}

/**
 * What the page script `name` reported of its latest run, for the code that
 * loads it (an extension's runner page reads it after each swap).
 *
 * @param name - The name the script declared.
 * @returns The result, or `undefined` before the script ran.
 */
export function readPageScriptResult(name: string) {
  return slotOfPage().results.get(name);
}
