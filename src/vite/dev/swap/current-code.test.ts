import { createLineModuleRunner } from "#src/vite/dev/runner.js";
import { startModuleServer } from "#src/vite/dev/server.js";
import { connectModulePipe, ModuleEnvironmentName, modulePipeName } from "#src/vite/dev/workers/module-pipe.js";
import { removeFolder } from "#test/support/remove-folder.ts";
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

// Two threads on one dev server, the second always asking for a module once
// the server has compiled it for the first, as a busy thread does.

const LATE_MILLISECONDS = 400;
const DEADLINE_MILLISECONDS = 10_000;
const POLL_MILLISECONDS = 25;
const SETTLE_MILLISECONDS = 700;

interface Valued {
  readonly value: () => number;
}

function thread({ pipe, delay }: {
  readonly pipe: string;
  readonly delay: () => number;
}) {
  const port = connectModulePipe({
    name: pipe,
    environment: ModuleEnvironmentName.WINDOW
  });
  const modules = createLineModuleRunner({
    line: {
      send(payload) {
        setTimeout(() => port.postMessage(payload), delay());
      },
      listen: handler => port.on("message", handler)
    }
  });
  return {
    load: (file: string) => modules.runner.import<Valued>(file),
    async close() {
      await modules.runner.close();
      port.close();
    }
  };
}

async function start() {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-threads-")));
  const pipe = modulePipeName();
  const server = await startModuleServer({
    root,
    pipe
  });
  let late = 0;
  const first = thread({
    pipe,
    delay: () => 0
  });
  const second = thread({
    pipe,
    delay: () => late
  });
  function save({ file, text }: {
    readonly file: string;
    readonly text: string;
  }) {
    writeFileSync(path.join(root, file), text);
    return path.join(root, file);
  }

  return {
    first,
    second,
    save,
    async slowDown() {
      await sleep(SETTLE_MILLISECONDS);
      late = LATE_MILLISECONDS;
    },
    async close() {
      await first.close();
      await second.close();
      await server.close();
      await removeFolder(root);
    }
  };
}

let threads: Awaited<ReturnType<typeof start>> | undefined;

function active() {
  assert.ok(threads !== undefined);
  return threads;
}

before(async () => {
  threads = await start();
});
after(() => threads?.close());

async function settle({ modules, value }: {
  readonly modules: readonly Valued[];
  readonly value: number;
}) {
  const deadline = Date.now() + DEADLINE_MILLISECONDS;
  while (modules.some(module => module.value() !== value) && Date.now() < deadline) {
    await sleep(POLL_MILLISECONDS);
  }

  assert.deepEqual(modules.map(module => module.value()), modules.map(() => value));
}

test("a thread that asks for a changed module after another had it compiled still gets the change", async () => {
  const { first, second, save, slowDown } = active();
  const file = save({
    file: "counter.js",
    text: "export function value() { return 1; }\n"
  });
  const modules = await Promise.all([first.load(file), second.load(file)]);
  await slowDown();
  for (const value of [2, 3]) {
    save({
      file: "counter.js",
      text: `export function value() { return ${value}; }\n`
    });
    await settle({
      modules,
      value
    });
  }
});

// 0.2.6 and earlier: the code of the module that takes the change says nothing of it, and only the first to ask was told.
// A window that compared its modules with a new server was the first itself, so the save made meanwhile never showed
test("a module whose import changed is taken by a thread that asks after another, though its own code is the same", async () => {
  const { first, second, save, slowDown } = active();
  save({
    file: "note.txt",
    text: "1"
  });
  const file = save({
    file: "reader.js",
    text: "import note from \"./note.txt?raw\";\nexport function value() { return Number(note); }\n"
  });
  const modules = await Promise.all([first.load(file), second.load(file)]);
  await slowDown();
  for (const value of [2, 3]) {
    save({
      file: "note.txt",
      text: String(value)
    });
    await settle({
      modules,
      value
    });
  }
});
