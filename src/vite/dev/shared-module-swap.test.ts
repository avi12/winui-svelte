import { createWindowModuleRunner, SWAPPED_EVENT } from "#src/vite/dev/runner.js";
import { ClientKind } from "#src/dev/kernel/protocol.js";
import { startSwapHarness, swapReports } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { MessageChannel } from "node:worker_threads";

// A module both the window and a background thread import, from a folder
// outside the app's root (a workspace package), swaps in both threads

const FIRST = "function makeSchema(names: string[]) { return { accepts: (name: string) => names.includes(name) }; }\nexport const viewSchema = makeSchema([\"idle\"]);\nexport function view() { return \"v1\"; }\n";
const SECOND = "function makeSchema(names: string[]) { return { accepts: (name: string) => names.includes(name) }; }\nexport const viewSchema = makeSchema([\"idle\", \"speaking\"]);\nexport function view() { return \"v2\"; }\n";
const DEADLINE_MILLISECONDS = 15_000;
let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;
let outside = "";

function active() {
  assert.ok(harness !== null);
  return harness;
}

before(async () => {
  harness = await startSwapHarness("shared-swap");
  outside = realpathSync.native(mkdtempSync(path.join(active().root, "..", "outside-")));
  await active().settle();
});

after(async () => {
  await harness?.close();
  rmSync(outside, {
    recursive: true,
    force: true
  });
});

test("an edit of a shared module outside the root makes the background thread build again what it built from the module", async () => {
  const { root, server } = active();
  mkdirSync(outside, {
    recursive: true
  });
  const shared = path.join(outside, "protocol", "view.ts");
  mkdirSync(path.dirname(shared), {
    recursive: true
  });
  const manifest = {
    name: "linked-protocol",
    type: "module",
    exports: {
      "./view": "./view.ts"
    }
  };
  writeFileSync(path.join(outside, "protocol", "package.json"), JSON.stringify(manifest));
  writeFileSync(shared, FIRST);
  mkdirSync(path.join(root, "node_modules"), { recursive: true });
  const link = path.join(root, "node_modules", "linked-protocol");
  symlinkSync(path.dirname(shared), link, "junction");
  writeFileSync(path.join(root, "use.ts"), `import { view, viewSchema } from "linked-protocol/view";\nexport const current = () => view();\nexport const checker = [viewSchema].map(schema => ({ check: (name: string) => schema.accepts(name) }))[0];\nexport const accepts = (name: string) => checker.check(name);\n`);
  const channel = new MessageChannel();
  server.attachClient({
    environment: ClientKind.WORKER,
    port: channel.port1
  });
  const background = createWindowModuleRunner(channel.port2);
  await active().runner.import(path.join(root, "use.ts"));
  const backgroundModule = await background.runner.import(path.join(root, "use.ts"));
  assert.equal(backgroundModule["current"](), "v1");
  assert.equal(backgroundModule["accepts"]("speaking"), false);

  const swapped = Promise.withResolvers<null>();
  const timer = setTimeout(() => swapped.reject(new Error("the background thread got no swap")), DEADLINE_MILLISECONDS);
  background.runner.hmrClient?.customListenersMap.set(SWAPPED_EVENT, [
    (data: unknown) => {
      if (swapReports({
        data,
        file: shared
      })) {
        swapped.resolve(null);
      }
    }
  ]);
  writeFileSync(shared, SECOND);
  try {
    await swapped.promise;
  } finally {
    clearTimeout(timer);
  }

  assert.equal(backgroundModule["current"](), "v2");
  assert.equal(backgroundModule["accepts"]("speaking"), true);
  unlinkSync(link);
  await background.runner.close();
  channel.port1.close();
  channel.port2.close();
});
