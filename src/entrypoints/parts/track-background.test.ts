import { definePart } from "./define-part.ts";
import { partsRegistry } from "./part-group.ts";
import { BACKGROUND_PARTS } from "./track-background.ts";
import { commitSwap } from "#src/dev/runtime/swap-report.js";
import { defineBackground } from "#src/entrypoints/define-entrypoints.js";
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

globalThis.__WINUI_DEV__ = true;

const CONTEXT = {
  args: [],
  isDev: true
};

function recording({ name, events }: {
  readonly name: string;
  readonly events: string[];
}) {
  return definePart({
    name,
    start: () => events.push(name)
  });
}

beforeEach(() => {
  const { groups, mains } = partsRegistry();
  for (const group of groups.values()) {
    group.unwatch?.();
  }

  groups.clear();
  mains.clear();
});

test("a main that changed is named in the next swap report, and is not run again", async () => {
  const events: string[] = [];
  await defineBackground({ main() { events.push("main 1"); } }).main(CONTEXT);
  defineBackground({ main() { events.push("main 2"); } });
  const report = commitSwap({ modules: [] });
  assert.deepEqual(events, ["main 1"]);
  assert.ok(report.unswappable.some(({ subject, reason }) => subject.includes("main") && reason.includes("not run again")));
});

test("defineBackground starts its parts before main, and takes new parts at a swap", async () => {
  const events: string[] = [];
  const storage = recording({
    name: "storage",
    events
  });
  await defineBackground({
    parts: [storage],
    main() { events.push("main"); }
  }).main(CONTEXT);
  assert.deepEqual(events, ["storage", "main"]);

  const tray = recording({
    name: "tray",
    events
  });
  defineBackground({ parts: [storage, tray] });
  commitSwap({ modules: [] });
  await partsRegistry().groups.get(BACKGROUND_PARTS)?.queue;
  assert.deepEqual(events, ["storage", "main", "tray"]);
});

test("defineBackground takes parts as a function that is read again at each swap, so a part from another module is the new one", async () => {
  const events: string[] = [];
  let storage = recording({
    name: "storage",
    events
  });
  const options = { parts: () => [storage] };
  await defineBackground(options).main(CONTEXT);
  assert.deepEqual(events, ["storage"]);

  storage = definePart({
    name: "storage",
    start: () => events.push("storage v2")
  });
  commitSwap({ modules: [] });
  await partsRegistry().groups.get(BACKGROUND_PARTS)?.queue;
  assert.deepEqual(events, ["storage", "storage v2"]);
});
