import type { DevSwapReport } from "#src/dev/runtime/swap-report.js";
import { formatSwapReport, onDevSwap } from "#src/dev/runtime/swap-report.js";
import { createWindowModuleRunner } from "#src/vite/dev/runner.js";
import { startModuleServer } from "#src/vite/dev/server.js";
import { keptStateSettings } from "#src/vite/plugins/component-state/plugin.js";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { MessageChannel } from "node:worker_threads";

// A saved component under the real dev server and module runner, over a
// renderer with no window: its state, a rune module's class and a list row.

const SOURCE_FOLDER = path.join(import.meta.dirname, "..", "..", "..");
const ROW_SOURCE = path.join(SOURCE_FOLDER, "components", "hand-written", "items", "rows", "row-source.svelte.ts").replaceAll(path.sep, "/");
const TREE = path.join(SOURCE_FOLDER, "renderer", "tree", "document.ts").replaceAll(path.sep, "/");
const PROBE = path.join(SOURCE_FOLDER, "renderer", "testing", "tree-probe.ts").replaceAll(path.sep, "/");
const DEADLINE_MILLISECONDS = 15_000;
const POLL_MILLISECONDS = 25;
// The watcher takes a file written as it starts for part of its first scan.
const WATCH_SETTLE_MILLISECONDS = 500;

const STAGE = `export class Stage {
  step = $state(0);
  next() {
    this.step += 1;
  }
}
`;

function page({ title, item }: { title: string; item: string }) {
  return `<script lang="ts">
  import { RowSource } from "${ROW_SOURCE}";
  import { Stage } from "./stage.svelte.ts";
  let count = $state(0);
  const stage = new Stage();
  const row = new RowSource("${item}");
  globalThis.componentStateTest = () => { count += 1; stage.next(); };
</script>
<fake-text-block>${title} {count} {stage.step} {row.current}</fake-text-block>
`;
}

const ENTRY = `import { mountOnTree } from "${TREE}";
import { outline, probeRenderer } from "${PROBE}";
import { flushSync } from "svelte";
import Page from "./Page.svelte";
const target = probeRenderer.createFragment();
mountOnTree({ component: Page, props: {}, renderer: probeRenderer, target });
export function act() {
  globalThis.componentStateTest();
  flushSync();
}
export const text = () => outline(target);
`;

interface Entry {
  act: () => void;
  text: () => string;
}

let root = "";
const channel = new MessageChannel();
let server: Awaited<ReturnType<typeof startModuleServer>> | undefined;
let runner: ReturnType<typeof createWindowModuleRunner>["runner"] | undefined;
const reports: DevSwapReport[] = [];

function write({ name, code }: { name: string; code: string }) {
  writeFileSync(path.join(root, name), code);
}

before(async () => {
  // Inside the repository, so that the app finds Svelte
  const parent = path.join(SOURCE_FOLDER, "..", ".verify");
  mkdirSync(parent, { recursive: true });
  root = realpathSync.native(mkdtempSync(path.join(parent, "component-state-")));
  write({
    name: "stage.svelte.ts",
    code: STAGE
  });
  write({
    name: "Page.svelte",
    code: page({
      title: "first",
      item: "old"
    })
  });
  write({
    name: "entry.ts",
    code: ENTRY
  });
  onDevSwap(report => reports.push(report));
  server = await startModuleServer({
    root,
    port: channel.port1
  });
  ({ runner } = createWindowModuleRunner(channel.port2));
  await wait(WATCH_SETTLE_MILLISECONDS);
});

after(async () => {
  await runner?.close();
  await server?.close();
  channel.port1.close();
  channel.port2.close();
  rmSync(root, {
    recursive: true,
    force: true
  });
});

test("a markup save keeps the state of the component and of its rune module's class, and shows the row of now", async () => {
  assert.ok(runner !== undefined);
  const entry = await runner.import<Entry>(path.join(root, "entry.ts"));
  assert.match(entry.text(), /"first 0 0 old"/u);
  entry.act();
  assert.match(entry.text(), /"first 1 1 old"/u);

  write({
    name: "Page.svelte",
    code: page({
      title: "second",
      item: "new"
    })
  });
  for (let elapsed = 0; elapsed < DEADLINE_MILLISECONDS && !entry.text().includes("second"); elapsed += POLL_MILLISECONDS) {
    await wait(POLL_MILLISECONDS);
  }

  assert.match(entry.text(), /"second 1 1 new"/u);
  entry.act();
  assert.match(entry.text(), /"second 2 2 new"/u);
  const [report] = reports;
  assert.ok(report !== undefined);
  assert.equal(formatSwapReport(report), "swapped 1 module; kept state carried over (Page.svelte: 2 states)");
  assert.equal(
    formatSwapReport({
    ...report,
    kept: [
      {
        name: "count of Page.svelte",
        isRecreated: true,
        how: "its initialiser changed"
      }
    ]
  }), "swapped 1 module; state started over (count of Page.svelte: its initialiser changed)"
  );
});

const TWIN = "<fake-text-block>twin</fake-text-block>\n";

test("a component says whether it is the one on screen, unless a module of the app's could have changed under it", async () => {
  assert.ok(runner !== undefined);
  write({
    name: "Twin.svelte",
    code: TWIN
  });
  write({
    name: "helper.ts",
    code: "export const helped = () => 1;\n"
  });
  write({
    name: "Helped.svelte",
    code: `<script lang="ts">import Twin from "./Twin.svelte"; import { helped } from "./helper.ts";</script><Twin />{helped()}\n`
  });
  write({
    name: "Holder.svelte",
    code: `<script lang="ts">import Twin from "./Twin.svelte";</script><Twin />\n`
  });
  write({
    name: "marks.ts",
    code: `import { HMR } from "svelte/internal/client";
import Helped from "./Helped.svelte";
import Holder from "./Holder.svelte";
import Twin from "./Twin.svelte";
export const marks = [Twin, Holder, Helped].map(component => Object.getOwnPropertySymbols(component[HMR].fn).map(key => component[HMR].fn[key]).find(value => value.code !== undefined)?.imports().includes(Twin));
`
  });
  const { marks } = await runner.import<{ marks: unknown }>(path.join(root, "marks.ts"));
  assert.deepEqual(marks, [false, true, undefined]);
});

test("state is kept for the app's files under a dev server only, and the config turns it, or only the moving of components, off", async () => {
  const settings = keptStateSettings();
  settings.configure({
    command: "serve",
    isProduction: false,
    root
  });
  assert.match(String(await settings.swapModule()), /\/index\.[jt]s$/u);
  const page = path.join(root, "Page.svelte");

  async function areKept(options: { command: "serve" | "build"; isProduction: boolean }) {
    settings.configure({
      ...options,
      root
    });
    return await Promise.all([settings.isKeptIn(page), settings.isKeptIn(ROW_SOURCE), settings.swapModule().then(file => file !== undefined)]);
  }

  assert.deepEqual(
    await areKept({
    command: "serve",
    isProduction: false
  }), [true, false, true]
  );
  assert.deepEqual(
    await areKept({
    command: "build",
    isProduction: true
  }), [false, false, false]
  );

  // Without the moving of components, by the swap that leaves it out
  write({
    name: "winui.config.ts",
    code: "export default { dev: { componentMoves: false } };\n"
  });
  assert.deepEqual(
    await areKept({
    command: "serve",
    isProduction: false
  }), [true, false, true]
  );
  assert.match(String(await settings.swapModule()), /\/state-only\.[jt]s$/u);

  write({
    name: "winui.config.ts",
    code: "export default { dev: { componentState: false } };\n"
  });
  assert.deepEqual(
    await areKept({
    command: "serve",
    isProduction: false
  }), [false, false, false]
  );
});
