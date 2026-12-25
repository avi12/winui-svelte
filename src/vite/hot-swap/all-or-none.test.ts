import { DEV_ENTRIES_ENV } from "#src/dev/attach/dev-variables.js";
import { onDevSwap } from "#src/dev/runtime/swap-report.js";
import type { DevSwapReport } from "#src/dev/runtime/swap-report.js";
import { spawnWorker } from "#src/dev/workers/spawn.js";
import { HOT_UPDATE_FAILED } from "#src/vite/runtime/runtime-patch.js";
import { PACKAGE_FOLDERS_VARIABLE } from "#src/vite/hot-swap/package-folders.js";
import { WORKER_SWAP_SKIP } from "#test/support/node-only.ts";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { afterEach, before, beforeEach, test } from "node:test";

// A rebuild of the package applies whole or not at all, in a window and in a
// worker, and what never swaps in a running thread (Svelte) stays as it is.

const SWAPPED = /swapped \d+ module/u;
const TAKEN_BACK = /the change was taken back/u;
const REPLY_DEADLINE_MILLISECONDS = 15_000;
const reports: DevSwapReport[] = [];
let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

before(() => {
  onDevSwap(report => reports.push(report));
});

// A window of its own for each test: what one leaves broken on disk is part of every later change
beforeEach(async () => {
  harness = await startSwapHarness("all-or-none");
  await active().settle();
});

afterEach(async () => {
  delete process.env[PACKAGE_FOLDERS_VARIABLE];
  await harness?.close();
  harness = null;
});

// A package of the app's own folder, whose modules swap as this package's do.
function packageNamed(name: string) {
  const folder = path.join(active().root, name);
  mkdirSync(folder, { recursive: true });
  process.env[PACKAGE_FOLDERS_VARIABLE] = folder;
  return {
    write(files: Readonly<Record<string, string>>) {
      for (const [file, code] of Object.entries(files)) {
        active().write({
          name: `${name}/${file}`,
          code
        });
      }
    },
    /** Writes files as one build, and waits for the line that says how the window took it. */
    async rebuild({ files, line }: {
      files: Readonly<Record<string, string>>;
      line: RegExp;
    }) {
      active().lines.length = 0;
      reports.length = 0;
      this.write(files);
      await active().logged(line);
    }
  };
}

function part({ name, version }: {
  name: string;
  version: number;
}) {
  return `export const kept = new Map();\nexport function ${name}() { return "${name}${version}"; }\n`;
}

test("one module of three that throws leaves all three on the code they had, with their state, and a good build then applies", async () => {
  const built = packageNamed("three");
  built.write({
    "one.js": part({
      name: "one",
      version: 1
    }),
    "two.js": part({
      name: "two",
      version: 1
    }),
    "three.js": part({
      name: "three",
      version: 1
    })
  });
  const app = active().write({
    name: "three-app.js",
    code: `import * as one from "./three/one.js";
import * as two from "./three/two.js";
import * as three from "./three/three.js";
export const states = () => [one.kept, two.kept, three.kept];
export const names = () => [one.one(), two.two(), three.three()].join();
`
  });
  const { states, names } = await active().runner.import<{
    states: () => Map<string, number>[];
    names: () => string;
  }>(app);
  for (const state of states()) {
    state.set("mine", 1);
  }

  await active().settle();
  await built.rebuild({
    line: TAKEN_BACK,
    files: {
      "one.js": part({
        name: "one",
        version: 2
      }),
      "two.js": part({
        name: "two",
        version: 2
      }),
      "three.js": `${part({
        name: "three",
        version: 2
      })}throw new Error("broken on purpose");\n`
    }
  });

  assert.equal(names(), "one1,two1,three1");
  assert.deepEqual(states().map(state => state.get("mine")), [1, 1, 1]);
  assert.equal(reports.length, 0, "a change that was taken back is not reported as a swap");
  assert.equal(active().lines.filter(line => line.includes("broken on purpose")).length, 1);

  await built.rebuild({
    line: SWAPPED,
    files: {
      "three.js": part({
        name: "three",
        version: 3
      })
    }
  });

  assert.equal(names(), "one2,two2,three3");
  assert.deepEqual(states().map(state => state.get("mine")), [1, 1, 1]);
});

test("a module that was disposed for a build that failed sets itself up again", async () => {
  const built = packageNamed("disposed");
  const timer = (version: number) => `export const running = globalThis.__running ??= new Set();
const me = { version: ${version} };
running.add(me);
import.meta.hot?.dispose(() => running.delete(me));
`;
  built.write({
    "timer.js": timer(1),
    "other.js": "export const other = 1;\n"
  });
  const app = active().write({
    name: "disposed-app.js",
    code: "import \"./disposed/other.js\";\nexport { running } from \"./disposed/timer.js\";\n"
  });
  const { running } = await active().runner.import<{ running: Set<{ version: number }> }>(app);
  await active().settle();

  await built.rebuild({
    line: TAKEN_BACK,
    files: {
      "timer.js": timer(2),
      "other.js": "export const other = 2;\nthrow new Error(\"no build\");\n"
    }
  });

  assert.deepEqual([...running].map(({ version }) => version), [1]);
});

test("an export that moved to another module of the build is not taken for a removed one", async () => {
  const built = packageNamed("moved");
  built.write({
    "from.js": "export function stays() { return 1; }\nexport function moves() { return 1; }\n",
    "to.js": "export function there() { return 1; }\n",
    "Main.svelte": "<script module>\n  import { stays, moves } from \"./from.js\";\n  import { there } from \"./to.js\";\n  globalThis.__sum = () => stays() + moves() + there();\n</script>\n"
  });
  const app = active().write({
    name: "moved-app.js",
    code: "import \"./moved/Main.svelte\";\nexport const sum = () => globalThis.__sum();\n"
  });
  const { sum } = await active().runner.import<{ sum: () => number }>(app);
  assert.equal(sum(), 3);
  await active().settle();

  await built.rebuild({
    line: SWAPPED,
    files: {
      "from.js": "export function stays() { return 10; }\n",
      "to.js": "export function there() { return 10; }\nexport function moves() { return 10; }\n",
      "Main.svelte": "<script module>\n  import { stays } from \"./from.js\";\n  import { there, moves } from \"./to.js\";\n  globalThis.__sum = () => stays() + moves() + there();\n</script>\n"
    }
  });

  assert.equal(sum(), 30);
  assert.deepEqual(active().lines.filter(line => line.includes("no longer exports")), []);
});

test("a build whose component reads an export the build dropped is refused whole", async () => {
  const built = packageNamed("dropped");
  const view = (version: number) => `<script module>\n  import { read } from "./read.js";\n  export const seen = () => ${version} * read();\n</script>\n`;
  built.write({
    "read.js": "export function read() { return 1; }\nexport function spare() { return 1; }\n",
    "View.svelte": view(1)
  });
  const app = active().write({
    name: "dropped-app.js",
    code: "import * as view from \"./dropped/View.svelte\";\nimport { spare } from \"./dropped/read.js\";\nexport const seen = () => view.seen() + spare();\n"
  });
  const { seen } = await active().runner.import<{ seen: () => number }>(app);
  assert.equal(seen(), 2);
  await active().settle();

  await built.rebuild({
    line: TAKEN_BACK,
    files: {
      "read.js": "export function spare() { return 100; }\n",
      "View.svelte": view(2)
    }
  });

  assert.equal(seen(), 2);
});

test("a component of the package that cannot mount takes the whole build back", async () => {
  const built = packageNamed("mounting");
  // What Svelte's patched hot update calls when a new version throws as it mounts
  const failing = `globalThis[Symbol.for(${JSON.stringify(HOT_UPDATE_FAILED)})](new Error("could not mount"));`;
  const view = ({ version, extra = "" }: {
    version: number;
    extra?: string;
  }) => `<script module>\n  globalThis.__view = ${version};\n  ${extra}\n</script>\n`;
  built.write({
    "core.js": "export function core() { return 1; }\n",
    "View.svelte": view({ version: 1 })
  });
  const app = active().write({
    name: "mounting-app.js",
    code: "import \"./mounting/View.svelte\";\nimport { core } from \"./mounting/core.js\";\nexport const read = () => [core(), globalThis.__view].join();\n"
  });
  const { read } = await active().runner.import<{ read: () => string }>(app);
  assert.equal(read(), "1,1");
  await active().settle();

  await built.rebuild({
    line: TAKEN_BACK,
    files: {
      "core.js": "export function core() { return 2; }\n",
      "View.svelte": view({
        version: 2,
        extra: failing
      })
    }
  });

  assert.equal(read(), "1,1");
  assert.equal(reports.length, 0);

  await built.rebuild({
    line: SWAPPED,
    files: {
      "View.svelte": view({ version: 3 })
    }
  });

  assert.equal(read(), "2,3");
});

test("another version of Svelte, and an app module saved after it, leave the running one alone and say so once", async () => {
  const folder = path.join(active().root, "node_modules", "svelte");
  mkdirSync(path.join(folder, "src"), { recursive: true });
  const install = ({ version, code }: {
    version: string;
    code: string;
  }) => {
    active().write({
      name: "node_modules/svelte/package.json",
      code: JSON.stringify({
        name: "svelte",
        version,
        type: "module"
      })
    });
    const file = active().write({
      name: "node_modules/svelte/src/index.js",
      code
    });
    for (const environment of Object.values(active().server.environments)) {
      for (const node of environment.moduleGraph.getModulesByFile(file.replaceAll(path.sep, "/")) ?? []) {
        environment.moduleGraph.invalidateModule(node);
      }
    }
  };
  const module = (version: number) => `globalThis.__svelteRuns = (globalThis.__svelteRuns ?? 0) + 1;\nexport const live = { version: ${version} };\n`;
  install({
    version: "9.0.0",
    code: module(1)
  });
  const appCode = (word: string) => `import { live } from "./node_modules/svelte/src/index.js";\nexport function read() { return "${word}" + live.version + globalThis.__svelteRuns; }\n`;
  const app = active().write({
    name: "svelte-app.js",
    code: appCode("a")
  });
  const { read } = await active().runner.import<{ read: () => string }>(app);
  assert.equal(read(), "a11");
  await active().settle();
  active().lines.length = 0;

  install({
    version: "9.0.1",
    code: module(2)
  });
  await active().revalidate();
  await active().revalidate();
  assert.equal(read(), "a11");
  await active().edit({
    file: app,
    code: appCode("b")
  });

  assert.equal(read(), "b11");
  const held = active().lines.filter(line => line.includes("svelte 9.0"));
  assert.equal(held.length, 1);
  assert.match(held[0] ?? "", /svelte 9\.0\.0 goes on running, though svelte 9\.0\.1 is served now/u);
});

test("a package rebuild evaluates no unchanged app module of a worker again", { skip: WORKER_SWAP_SKIP }, async () => {
  const built = packageNamed("worked");
  built.write({
    "count.js": "let count = 0;\nexport function next() { count += 1; return `v1:${count}`; }\n",
    "same.js": "export const same = 1;\n"
  });
  active().write({
    name: "started.js",
    code: "import { same } from \"./worked/same.js\";\nglobalThis.__started = (globalThis.__started ?? 0) + same;\n"
  });
  const job = active().write({
    name: "job.js",
    code: "import \"./started.js\";\nimport { parentPort } from \"node:worker_threads\";\nimport { next } from \"./worked/count.js\";\nglobalThis.__jobs = (globalThis.__jobs ?? 0) + 1;\nparentPort.on(\"message\", () => parentPort.postMessage(`${next()} ${globalThis.__started} ${globalThis.__jobs}`));\n"
  });
  process.env[DEV_ENTRIES_ENV] = JSON.stringify({ job });
  const worker = spawnWorker({
    entry: "job",
    url: "unused.js"
  });
  try {
    const ask = async () => {
      const reply = once(worker, "message", { signal: AbortSignal.timeout(REPLY_DEADLINE_MILLISECONDS) });
      worker.postMessage("go");
      const [message] = await reply;
      return String(message);
    };
    assert.equal(await ask(), "v1:1 1 1");
    await active().settle();

    built.write({ "count.js": "let count = 0;\nexport function next() { count += 1; return `v2:${count}`; }\n" });
    const deadline = Date.now() + REPLY_DEADLINE_MILLISECONDS;
    let answer = await ask();
    while (answer.startsWith("v1") && Date.now() < deadline) {
      await active().settle();
      answer = await ask();
    }

    assert.match(answer, /^v2:\d+ 1 1$/u);
    assert.notEqual(answer, "v2:1 1 1", "the package's own state goes on");
  } finally {
    await worker.terminate();
    delete process.env[DEV_ENTRIES_ENV];
  }
});
