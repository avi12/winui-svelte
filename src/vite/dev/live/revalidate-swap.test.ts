import { LiveEvent } from "./events.ts";
import { onDevLog } from "#src/dev/attach/dev-log.js";
import { DevRunIgnored } from "#src/dev/workers/dev-run-file.js";
import { createLineModuleRunner, LOG_EVENT } from "#src/vite/dev/runner.js";
import type { RunnerLine } from "#src/vite/dev/swap/hmr-hooks.js";
import { localLine } from "#src/vite/runner-format/local-line.js";
import { versioned } from "#src/vite/runner-format/manifest.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// A dev run that takes a thread over revalidates it: what the run serves
// differently evaluates again, as one swap; a module that fails keeps the code
// it had, and says so; an unchanged module does not evaluate again.

const DEADLINE_MILLISECONDS = 5000;
const POLL_MILLISECONDS = 20;
const ENTRY = "C:/app/entry.ts";
const CHANGED = "C:/app/changed.ts";
const BROKEN = "C:/app/broken.ts";
const UNCHANGED = "C:/app/unchanged.ts";

// A module as the server's transform writes it: it counts its evaluations, then exports `value`
function counted({ id, value }: { readonly id: string; readonly value: string }) {
  return `const key = Symbol.for(${JSON.stringify(id)});
Reflect.set(globalThis, key, (Reflect.get(globalThis, key) ?? 0) + 1);
const value = ${JSON.stringify(value)};
__vite_ssr_exportName__("value", () => { try { return value } catch {} });
`;
}

function evaluations(id: string) {
  return Object.getOwnPropertyDescriptor(globalThis, Symbol.for(id))?.value;
}

const ENTRY_CODE = `__vite_ssr_exportName__("read", () => { try { return read } catch {} });
const changed = await __vite_ssr_import__(${JSON.stringify(CHANGED)}, {"importedNames":["value"]});
const broken = await __vite_ssr_import__(${JSON.stringify(BROKEN)}, {"importedNames":["value"]});
const unchanged = await __vite_ssr_import__(${JSON.stringify(UNCHANGED)}, {"importedNames":["value"]});
function read() {
  return [changed.value, broken.value, unchanged.value].join(":");
}
`;

function moduleOf({ id, code }: { readonly id: string; readonly code: string }) {
  return {
    code,
    id,
    file: id,
    url: id
  };
}

const manifest = versioned({
  entry: ENTRY,
  builtins: [],
  requests: Object.fromEntries([ENTRY, CHANGED, BROKEN, UNCHANGED].map(id => [id, id])),
  modules: {
    [ENTRY]: moduleOf({
      id: ENTRY,
      code: ENTRY_CODE
    }),
    [CHANGED]: moduleOf({
      id: CHANGED,
      code: counted({
        id: CHANGED,
        value: "old"
      })
    }),
    [BROKEN]: moduleOf({
      id: BROKEN,
      code: counted({
        id: BROKEN,
        value: "kept"
      })
    }),
    [UNCHANGED]: moduleOf({
      id: UNCHANGED,
      code: counted({
        id: UNCHANGED,
        value: "same"
      })
    })
  },
  externals: {}
});

interface Entry {
  read: () => string;
}

function isEntry(value: unknown): value is Entry {
  return typeof value === "object" && value !== null && "read" in value && typeof value.read === "function";
}

async function until(isDone: () => boolean) {
  const deadline = Date.now() + DEADLINE_MILLISECONDS;
  while (!isDone()) {
    const isLate = Date.now() > deadline;
    if (isLate) {
      throw new Error("timed out");
    }

    await new Promise(resolve => setTimeout(resolve, POLL_MILLISECONDS));
  }
}

test("a revalidation swaps what changed once, keeps a failing module's code and leaves the unchanged alone", async () => {
  const local = localLine(manifest);
  const lines: string[] = [];
  let deliver: ((message: unknown) => void) | undefined;
  const line: RunnerLine = {
    send(payload) {
      const isLog = typeof payload === "object" && payload !== null && "event" in payload && payload.event === LOG_EVENT && "data" in payload;
      if (isLog) {
        lines.push(String(payload.data));
      }

      local.send(payload);
    },
    listen(listener) {
      deliver = listener;
      local.listen(listener);
    }
  };
  const logged: string[] = [];
  const stop = onDevLog(entry => {
    if (entry.reason === DevRunIgnored.SWAP_FAILED) {
      logged.push(entry.detail);
    }
  });
  const { runner } = createLineModuleRunner({ line });
  const entry: unknown = await runner.import(ENTRY);
  assert.ok(isEntry(entry));
  assert.equal(entry.read(), "old:kept:same");

  // What the dev run serves: one module changed, one that now throws
  manifest.modules[CHANGED] = moduleOf({
    id: CHANGED,
    code: counted({
      id: CHANGED,
      value: "new"
    })
  });
  manifest.modules[BROKEN] = moduleOf({
    id: BROKEN,
    code: "throw new Error(\"broken on purpose\");\n"
  });
  deliver?.({
    type: "custom",
    event: LiveEvent.REVALIDATE
  });
  await until(() => lines.some(text => text.startsWith("swapped")));
  stop();

  assert.equal(entry.read(), "new:kept:same");
  assert.equal(evaluations(CHANGED), 2);
  assert.equal(evaluations(BROKEN), 1);
  assert.equal(evaluations(UNCHANGED), 1);
  assert.equal(lines.filter(text => text.startsWith("swapped")).length, 1);
  assert.equal(logged.length, 1);
  assert.match(logged[0] ?? "", /broken on purpose/u);
  const again: unknown = await runner.import(BROKEN);
  assert.deepEqual({ ...Object(again) }, { value: "kept" });
  await runner.close();
});

test("a module the server cannot compile makes the whole rebuild wait, and says which module", async () => {
  const local = localLine(manifest);
  const lines: string[] = [];
  let deliver: ((message: unknown) => void) | undefined;
  const line: RunnerLine = {
    send(payload) {
      const isLog = typeof payload === "object" && payload !== null && "event" in payload && payload.event === LOG_EVENT && "data" in payload;
      if (isLog) {
        lines.push(String(payload.data));
      }

      local.send(payload);
    },
    listen(listener) {
      deliver = listener;
      local.listen(listener);
    }
  };
  const stop = onDevLog(() => undefined);
  for (const id of [CHANGED, BROKEN]) {
    manifest.modules[id] = moduleOf({
      id,
      code: counted({
        id,
        value: "again"
      })
    });
  }

  const { runner } = createLineModuleRunner({ line });
  const entry: unknown = await runner.import(ENTRY);
  assert.ok(isEntry(entry));
  const before = evaluations(CHANGED);

  const requestKeys = Object.keys(manifest.requests);
  const missing = requestKeys.find(key => key.includes(BROKEN));
  assert.ok(missing !== undefined);
  const request = manifest.requests[missing];
  delete manifest.requests[missing];
  manifest.modules[CHANGED] = moduleOf({
    id: CHANGED,
    code: counted({
      id: CHANGED,
      value: "newer"
    })
  });
  deliver?.({
    type: "custom",
    event: LiveEvent.REVALIDATE
  });
  await until(() => lines.some(text => text.includes("was not applied")));
  stop();
  manifest.requests[missing] = request ?? "";

  assert.match(lines.find(text => text.includes("was not applied")) ?? "", new RegExp(BROKEN, "u"));
  assert.equal(evaluations(CHANGED), before);
  assert.equal(lines.some(text => text.startsWith("swapped")), false);
  await runner.close();
});
