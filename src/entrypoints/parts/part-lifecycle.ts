import type { Part, PartStopReason } from "./define-part.ts";
import type { PartGroup } from "./part-group.ts";
import { withPinnedClosures } from "#src/dev/runtime/pinned-closures.js";

/**
 * Checks the parts and returns them: names are unique, and a part uses only
 * parts that come before it, so that the order they are written in is the order they start in.
 *
 * @param parts - The parts of a group.
 * @returns The same parts.
 */
export function orderedParts(parts: readonly Part[]) {
  const seen = new Set<string>();
  for (const part of parts) {
    if (seen.has(part.name)) {
      throw new Error(`Two parts are named "${part.name}"`);
    }

    const unknownUse = part.uses?.find(use => !seen.has(use));
    if (unknownUse !== undefined) {
      throw new Error(`Part "${part.name}" uses "${unknownUse}", which is not a part before it`);
    }

    seen.add(part.name);
  }

  return parts;
}

/**
 * Starts one part with the values of the parts it uses and what its last stop returned.
 *
 * @param options - The group and the part.
 * @returns What `start` returned.
 */
export async function startPart({ group, part }: {
  readonly group: PartGroup;
  readonly part: Part;
}) {
  const uses: Record<string, unknown> = {};
  for (const use of part.uses ?? []) {
    const used = group.running.get(use);
    if (used === undefined) {
      throw new Error(`Part "${part.name}" uses "${use}", which is not running`);
    }

    uses[use] = used.value;
  }

  const value = await part.start({
    uses,
    previous: group.carried.get(part.name),
    args: group.args,
    isDev: group.isDev
  });
  group.carried.delete(part.name);
  return value;
}

/**
 * Stops a running part, forgets it, and keeps what its `stop` returned for the next `start`.
 *
 * @param options - The group, the part's name and why it stops.
 */
export async function stopPart({ group, name, reason }: {
  readonly group: PartGroup;
  readonly name: string;
  readonly reason: PartStopReason;
}) {
  const running = group.running.get(name);
  group.running.delete(name);

  if (running === undefined) {
    return;
  }

  const { part, value } = running;
  function stop() {
    return part.stop?.(value, { reason });
  }

  group.carried.set(name, await (__WINUI_DEV__ ? withPinnedClosures(stop) : stop()));
}

/**
 * Starts every part of a group in order. This is all a build does with parts.
 *
 * @param group - The group.
 */
export async function startInOrder(group: PartGroup) {
  for (const part of orderedParts(group.definitions())) {
    const value = await startPart({
      group,
      part
    });
    group.running.set(part.name, {
      part,
      value,
      signature: "",
      followed: []
    });
  }
}
