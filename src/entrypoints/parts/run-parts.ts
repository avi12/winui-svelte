import type { Part } from "./define-part.ts";
import { partsRegistry } from "./part-group.ts";
import { startInOrder } from "./part-lifecycle.ts";
import { serveControl } from "./part-control.ts";
import { stopPartsWhenAppQuits } from "./quit-parts.ts";
import { startParts, updateParts, watchParts } from "./sync-parts.ts";

/** What `runParts` takes. */
export interface RunPartsOptions {
  /** Names the group; one group per name in a process. */
  readonly name: string;
  /** Returns the parts in start order. Called again at every dev sync, so it should read the module's current `parts`. */
  readonly parts: () => readonly Part[];
  /** The command-line arguments `start` receives. */
  readonly args?: readonly string[];
  /** Whether the app runs under `winui dev`; `start` receives it. */
  readonly isDev?: boolean;
  /** Where a line about a part going down or up goes under `winui dev`; the process's standard output when left out. */
  readonly report?: (line: string) => void;
}

function say(line: string) {
  process.stdout.write(`${line}\n`);
}

/**
 * Starts the parts of the app in order, each with the parts it uses. Under
 * `winui dev` a later save restarts only the parts whose own wiring changed, and the parts that use them,
 * handing what `stop` returned to `start`; a call with the name of a group
 * that already runs only takes the new parts for the next sync. In a build it starts the parts and does nothing else.
 *
 * @param options - The group's `name`, the `parts` it runs, and `args` and `isDev` for `start`.
 */
export async function runParts({ name, parts, args = [], isDev = __WINUI_DEV__, report = say }: RunPartsOptions) {
  const { groups } = partsRegistry();
  const existing = groups.get(name);
  if (existing !== undefined) {
    if (!__WINUI_DEV__) {
      throw new Error(`The parts "${name}" already run`);
    }

    updateParts({
      group: existing,
      parts
    });
    return;
  }

  const group = {
    name,
    args,
    isDev,
    definitions: parts,
    running: new Map(),
    carried: new Map(),
    lastWorking: new Map(),
    pending: new Map(),
    queue: Promise.resolve(),
    say: report
  };
  groups.set(name, group);
  stopPartsWhenAppQuits();

  if (!__WINUI_DEV__) {
    await startInOrder(group);
    return;
  }

  serveControl();
  watchParts(group);
  await startParts(group);
}
