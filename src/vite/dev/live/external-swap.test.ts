import { LiveEvent } from "./events.ts";
import { resultOf, startMessage } from "./dependencies/install-messages.ts";
import type { InstallResult } from "./dependencies/install-messages.ts";
import { createLineModuleRunner } from "#src/vite/dev/runner.js";
import { changingLine, isReadable } from "#test/support/served-line.ts";
import { removeFolder } from "#test/support/remove-folder.ts";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { pathToFileURL } from "node:url";

// A file Node loads itself, in another version: its importers read the new one through what they hold and never run again.
// An entry that ran again would open its window a second time.

const ENTRY = "C:/app/entry.ts";
const RUNS = Symbol.for("winui-svelte:test-entry-runs");
const DEPENDENCY = "dep";
const NAMES = ["value", "extra"];
const DEADLINE_MILLISECONDS = 5000;
const POLL_MILLISECONDS = 10;

let folder = "";

function entryRuns() {
  return Object.getOwnPropertyDescriptor(globalThis, RUNS)?.value;
}

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), "winui-external-swap-"));
  Object.assign(globalThis, { [RUNS]: 0 });
});

afterEach(() => removeFolder(folder));

function external({ file, code }: {
  readonly file: string;
  readonly code: string;
}) {
  const place = path.join(folder, file);
  writeFileSync(place, code);
  return {
    externalize: pathToFileURL(place).href,
    type: "module"
  };
}

function entryReading(read: string) {
  return {
    code: `Reflect.set(globalThis, Symbol.for("winui-svelte:test-entry-runs"), (Reflect.get(globalThis, Symbol.for("winui-svelte:test-entry-runs")) ?? 0) + 1);
const __vite_ssr_import_0__ = await __vite_ssr_import__(${JSON.stringify(DEPENDENCY)}, {"importedNames":["value"]});
const read = () => ${read};
__vite_ssr_exportName__("read", () => read);
`,
    id: ENTRY,
    file: ENTRY,
    url: ENTRY,
    invalidate: true
  };
}

/** A window's runner over `served`, and what it answers to an install. */
async function windowOver(served: Map<string, object>) {
  const results: InstallResult[] = [];
  const line = changingLine(served);
  let deliver: ((message: unknown) => void) | undefined;
  const { runner } = createLineModuleRunner({
    line: {
      send(payload: unknown) {
        const isResult = typeof payload === "object" && payload !== null && "event" in payload && payload.event === LiveEvent.INSTALL_RESULT && "data" in payload;
        const result = isResult ? resultOf(payload.data) : undefined;
        if (result !== undefined) {
          results.push(result);
        }

        line.send(payload);
      },
      listen(listener) {
        deliver = listener;
        line.listen(listener);
      }
    }
  });
  const entry: unknown = await runner.import(ENTRY);
  assert.ok(isReadable(entry));
  return {
    entry,
    results,
    runner,
    async install(transaction: number) {
      deliver?.(
        startMessage({
        transaction,
        moves: [],
        held: []
      })
      );
      const end = Date.now() + DEADLINE_MILLISECONDS;
      while (!results.some(result => result.transaction === transaction)) {
        assert.ok(Date.now() < end, "the thread never answered");
        await new Promise(resolve => setTimeout(resolve, POLL_MILLISECONDS));
      }
    },
    async finish({ transaction, isCommitted }: {
      readonly transaction: number;
      readonly isCommitted: boolean;
    }) {
      deliver?.({
        type: "custom",
        event: LiveEvent.INSTALL_FINISH,
        data: JSON.stringify({
          transaction,
          isCommitted
        })
      });
      await new Promise(resolve => setTimeout(resolve, POLL_MILLISECONDS * POLL_MILLISECONDS));
    }
  };
}

function exporting(value: string) {
  return NAMES.map(name => `export const ${name} = ${JSON.stringify(value)};\n`).join("");
}

test("the importers of another version of an external read it without running again, and read the older one when the change is taken back", async () => {
  const served = new Map<string, object>([[ENTRY, entryReading("__vite_ssr_import_0__.value")], [
    DEPENDENCY, external({
      file: "one.mjs",
      code: exporting("one")
    })
  ]]);
  const window = await windowOver(served);
  assert.equal(window.entry.read(), "one");

  served.set(
    DEPENDENCY, external({
    file: "two.mjs",
    code: exporting("two")
  })
  );
  await window.install(1);
  assert.equal(window.entry.read(), "two");
  await window.finish({
    transaction: 1,
    isCommitted: false
  });
  assert.equal(window.entry.read(), "one");

  await window.install(2);
  await window.finish({
    transaction: 2,
    isCommitted: true
  });
  assert.equal(window.entry.read(), "two");
  assert.deepEqual(window.results.map(({ isApplied }) => isApplied), [true, true]);
  assert.equal(entryRuns(), 1);
  await window.runner.close();
});

test("a version without an export that is still read, or that throws, is refused whole", async () => {
  const served = new Map<string, object>([[ENTRY, entryReading("__vite_ssr_import_0__.value")], [
    DEPENDENCY, external({
      file: "one.mjs",
      code: exporting("one")
    })
  ]]);
  const window = await windowOver(served);
  for (const [iFile, code] of ["export const extra = 1;\n", "throw new Error(\"broken on purpose\");\n"].entries()) {
    served.set(
      DEPENDENCY, external({
      file: `bad${iFile}.mjs`,
      code
    })
    );
    await window.install(iFile);
    await window.finish({
      transaction: iFile,
      isCommitted: false
    });
    assert.equal(window.entry.read(), "one");
  }

  assert.deepEqual(window.results.map(({ isApplied }) => isApplied), [false, false]);
  assert.match(window.results[0]?.reason ?? "", /no longer exports value/u);
  assert.match(window.results[1]?.reason ?? "", /broken on purpose/u);
  assert.equal(entryRuns(), 1);
  await window.runner.close();
});

test("a thread whose part throws before it compares anything tells the server at once", async () => {
  const served = new Map<string, object>([[ENTRY, entryReading("__vite_ssr_import_0__.value")], [
    DEPENDENCY, external({
      file: "one.mjs",
      code: exporting("one")
    })
  ]]);
  const window = await windowOver(served);
  Object.defineProperty(window.runner, "evaluatedModules", {
    get() {
      throw new Error("the graph cannot be read");
    }
  });
  await window.install(1);
  assert.deepEqual(window.results, [
    {
      transaction: 1,
      isApplied: false,
      reason: "the graph cannot be read"
    }
  ]);
});
