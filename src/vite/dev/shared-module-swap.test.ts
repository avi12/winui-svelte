import { createWindowModuleRunner, SWAPPED_EVENT } from "#src/vite/dev/runner.js";
import { ClientKind } from "#src/dev/kernel/protocol.js";
import { startSwapHarness, swapReports } from "#test/support/swap-harness.ts";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { MessageChannel } from "node:worker_threads";

// A module both the window and the background threads import, from a folder
// outside the app's root (a workspace package), swaps in every thread

function protocolOf({ version, names }: {
  version: string;
  names: readonly string[];
}) {
  return `function makeSchema(names: string[]) { return { accepts: (name: string) => names.includes(name) }; }
export const viewSchema = makeSchema(${JSON.stringify(names)});
export function view() { return "${version}"; }
`;
}

const FIRST = protocolOf({
  version: "v1",
  names: ["idle"]
});
const SECOND = protocolOf({
  version: "v2",
  names: ["idle", "speaking"]
});
const DEADLINE_MILLISECONDS = 15_000;
const RETRY_MILLISECONDS = 1000;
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

// A package of its own for each test: the server may still hold the last text of a file a test before edited
function linkPackage(name: string) {
  const folder = path.join(outside, name);
  mkdirSync(folder, { recursive: true });
  const manifest = {
    name,
    type: "module",
    exports: {
      "./view": "./view.ts"
    }
  };
  writeFileSync(path.join(folder, "package.json"), JSON.stringify(manifest));
  const shared = path.join(folder, "view.ts");
  writeFileSync(shared, FIRST);
  const modules = path.join(active().root, "node_modules");
  mkdirSync(modules, { recursive: true });
  const link = path.join(modules, name);
  symlinkSync(folder, link, "junction");
  return {
    shared,
    unlink: () => unlinkSync(link)
  };
}

interface Used {
  readonly current: () => unknown;
  readonly accepts: (name: string) => boolean;
}

// A thread as the app's: on a line of its own to the server, in the environment all background threads share
async function startThread(file: string) {
  const channel = new MessageChannel();
  active().server.attachClient({
    environment: ClientKind.WORKER,
    port: channel.port1
  });
  const { runner } = createWindowModuleRunner(channel.port2);
  return {
    module: await runner.import<Used>(file),
    swapped: (shared: string) => new Promise<void>(resolve => {
      runner.hmrClient?.customListenersMap.set(SWAPPED_EVENT, [
        (data: unknown) => {
          if (swapReports({
            data,
            file: shared
          })) {
            resolve();
          }
        }
      ]);
    }),
    async close() {
      await runner.close();
      channel.port1.close();
      channel.port2.close();
    }
  };
}

async function checkSharedSwap({ use, threadCount = 1 }: {
  use: string;
  threadCount?: number;
}) {
  const name = `linked-${randomUUID()}`;
  const { shared, unlink } = linkPackage(name);
  const useFile = active().write({
    name: `use-${name}.ts`,
    code: `import { view, viewSchema } from "${name}/view";
${use}export const current = () => view();
export const accepts = (name: string) => checker.check(name);
`
  });
  await active().runner.import(useFile);
  const threads = await Promise.all(Array.from({ length: threadCount }, () => startThread(useFile)));
  // Written until it is heard: the watcher takes a write in the moment it starts on a file for the file's first text
  const writing = setInterval(() => writeFileSync(shared, SECOND), RETRY_MILLISECONDS);
  const deadline = Promise.withResolvers<never>();
  const timer = setTimeout(() => deadline.reject(new Error("a background thread got no swap")), DEADLINE_MILLISECONDS);
  try {
    for (const { module } of threads) {
      assert.equal(module.current(), "v1");
      assert.equal(module.accepts("speaking"), false);
    }

    const swaps = Promise.all(threads.map(({ swapped }) => swapped(shared)));
    writeFileSync(shared, SECOND);
    await Promise.race([swaps, deadline.promise]);
    for (const { module } of threads) {
      assert.equal(module.current(), "v2");
      assert.equal(module.accepts("speaking"), true);
    }
  } finally {
    clearInterval(writing);
    clearTimeout(timer);
    unlink();
    await Promise.all(threads.map(thread => thread.close()));
  }
}

const IN_ITS_INITIALISER = "export const checker = [viewSchema].map(schema => ({ check: (name: string) => schema.accepts(name) }))[0];\n";

for (const [title, use] of [
  ["names the import in its initialiser", IN_ITS_INITIALISER],
  ["calls a local function that reads the import", "function make() { return [viewSchema].map(schema => ({ check: (name: string) => schema.accepts(name) }))[0]; }\nexport const checker = make();\n"],
  ["calls a local function that calls another that reads the import", "const build = () => ({ check: (name: string) => viewSchema.accepts(name) });\nfunction make() { return build(); }\nexport const checker = make();\n"]
] as const) {
  test(`an edit of a shared module makes the background thread build again a value whose initialiser ${title}`, () => checkSharedSwap({ use }));
}

test("every background thread builds the value again, not only the first to ask the server", () => checkSharedSwap({
  use: IN_ITS_INITIALISER,
  threadCount: 3
}));
