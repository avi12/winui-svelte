import { devRegistry } from "#src/dev/runtime/dev-registry.js";
import { onDevSwap, onDevSwapRolledBack } from "#src/dev/runtime/swap-report.js";
import { startModuleServer } from "#src/vite/dev/server.js";
import { PACKAGE_FOLDERS_VARIABLE } from "#src/vite/hot-swap/package-folders.js";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { once } from "node:events";
import { test } from "node:test";
import { MessageChannel } from "node:worker_threads";
import { DEV_ENTRIES_ENV, DEV_MODULE_SERVER_ENV } from "#src/dev/attach/dev-variables.js";
import { onDevLog } from "#src/dev/attach/dev-log.js";
import type { DevLogEntry } from "#src/dev/attach/dev-log.js";
import { DevRunIgnored } from "#src/dev/workers/dev-run-file.js";
import { modulePipeName } from "#src/vite/dev/workers/module-pipe.js";
import { devEntrySource } from "./dev-entries.ts";
import { spawnEntryProcess, spawnWorker } from "./spawn.ts";
import { WORKER_SWAP_SKIP } from "#test/support/node-only.ts";

const SETTLE_MILLISECONDS = 600;
const DEADLINE_MILLISECONDS = 20_000;

function appWith(source: string) {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-dev-worker-")));
  mkdirSync(path.join(root, "src"));
  writeFileSync(path.join(root, "package.json"), "{\"type\":\"module\"}");
  const file = path.join(root, "src", "job.ts");
  writeFileSync(file, source);
  return {
    root,
    file
  };
}

test("an entry the dev run does not know reads as undefined", () => {
  assert.equal(
    devEntrySource({
     name: "audio",
     environment: {} 
  }), undefined
  );
  assert.equal(
    devEntrySource({
     name: "audio",
     environment: {
     [DEV_ENTRIES_ENV]: "{\"other\":\"x\"}" 
  } 
  }), undefined
  );
  assert.equal(
    devEntrySource({
     name: "audio",
     environment: {
     [DEV_ENTRIES_ENV]: "not json" 
  } 
  }), undefined
  );
  assert.equal(
    devEntrySource({
     name: "audio",
     environment: {
     [DEV_ENTRIES_ENV]: "{\"audio\":\"C:/a.ts\"}" 
  } 
  }), "C:/a.ts"
  );
});

test("outside a dev run the worker is the bundle", async () => {
  const { root } = appWith("");
  const bundled = path.join(root, "bundled.mjs");
  writeFileSync(bundled, "import { parentPort } from 'node:worker_threads'; parentPort.postMessage('bundle');");
  const worker = spawnWorker({
    entry: "job",
    url: new URL(`file:///${bundled.replaceAll("\\", "/")}`)
  });
  const [message] = await once(worker, "message");
  assert.equal(message, "bundle");
  await worker.terminate();
  rmSync(root, { recursive: true });
});

const COUNTER_V1 = "let count = 0;\nexport function next() {\n  count += 1;\n  return `v1:${count}`;\n}\n";
const COUNTER_V2 = "let count = 0;\nexport function next() {\n  count += 1;\n  return `v2:${count}`;\n}\n";
const THREAD_ENTRY = "import { parentPort, workerData } from 'node:worker_threads';\nimport { next } from './counter.ts';\nparentPort.on('message', () => parentPort.postMessage(`${workerData.tag}/${next()}`));\n";
const PROCESS_ENTRY = "import { next } from './counter.ts';\nprocess.stdin.on('data', () => process.stdout.write(`${next()}\\n`));\n";

function within<TValue>({ promise, what }: {
  readonly promise: Promise<TValue>;
  readonly what: string;
}) {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error(`timed out: ${what}`)), DEADLINE_MILLISECONDS).unref();
    })
  ]);
}

async function devApp({ entry }: { readonly entry: string }) {
  const { root, file } = appWith(entry);
  const counter = path.join(root, "src", "counter.ts");
  writeFileSync(counter, COUNTER_V1);
  const link = new MessageChannel();
  const server = await startModuleServer({
    root,
    port: link.port1
  });
  await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
  return {
    file,
    counter,
    async close() {
      await server.close();
      link.port1.close();
      rmSync(root, {
        recursive: true,
        force: true
      });
    }
  };
}

function nextEvent<TValue>({ subscribe, what }: {
  readonly subscribe: (listener: (value: TValue) => void) => () => unknown;
  readonly what: string;
}) {
  return within({
    what,
    promise: new Promise<TValue>(resolve => {
      const stop = subscribe(value => {
        stop();
        resolve(value);
      });
    })
  });
}

test("a saved file swaps in a worker thread that keeps running, with its state, and is in the swap report", { skip: WORKER_SWAP_SKIP }, async () => {
  const app = await devApp({ entry: THREAD_ENTRY });
  process.env[DEV_ENTRIES_ENV] = JSON.stringify({ job: app.file });
  const worker = spawnWorker({
    entry: "job",
    url: "unused.js",
    workerData: {
      tag: "t"
    }
  });
  try {
    const ask = async () => {
      const reply = once(worker, "message");
      worker.postMessage("go");
      const [message] = await within({
        promise: reply,
        what: "a reply"
      });
      return message;
    };
    assert.equal(await ask(), "t/v1:1");
    const swapped = nextEvent({
      subscribe: onDevSwap,
      what: "the swap report"
    });
    writeFileSync(app.counter, COUNTER_V2);
    const report = await swapped;
    assert.deepEqual(report.modules.map(file => path.basename(file)), ["counter.ts"]);
    // The same thread, its counter kept, the new code
    assert.equal(await ask(), "t/v2:2");
    assert.equal(worker.threadId > 0, true);
  } finally {
    await worker.terminate();
    delete process.env[DEV_ENTRIES_ENV];
    await app.close();
  }
});

test("a rebuilt package reaches a worker thread as one settled batch, and the worker rebuilds its graph with its state kept", { skip: WORKER_SWAP_SKIP }, async () => {
  const app = await devApp({ entry: THREAD_ENTRY });
  process.env[PACKAGE_FOLDERS_VARIABLE] = path.dirname(app.counter);
  process.env[DEV_ENTRIES_ENV] = JSON.stringify({ job: app.file });
  const worker = spawnWorker({
    entry: "job",
    url: "unused.js",
    workerData: {
      tag: "t"
    }
  });
  try {
    const ask = async () => {
      const reply = once(worker, "message");
      worker.postMessage("go");
      const [message] = await within({
        promise: reply,
        what: "a reply"
      });
      return String(message);
    };
    assert.equal(await ask(), "t/v1:1");
    const threadId = worker.threadId;
    writeFileSync(app.counter, COUNTER_V2.replace("v2", "half"));
    writeFileSync(app.counter, COUNTER_V2);
    const deadline = Date.now() + DEADLINE_MILLISECONDS;
    let answer = await ask();
    while (answer.startsWith("t/v1") && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
      answer = await ask();
    }

    // The same thread, its counter kept across the rebuilt graph, the finished build's code
    assert.match(answer, /^t\/v2:\d+$/u);
    assert.ok(Number(answer.split(":")[1]) > 1, `the counter was reset: ${answer}`);
    assert.equal(worker.threadId, threadId);
  } finally {
    await worker.terminate();
    delete process.env[DEV_ENTRIES_ENV];
    delete process.env[PACKAGE_FOLDERS_VARIABLE];
    await app.close();
  }
});

test("a worker thread whose new code does not compile goes on with the old code, and the rollback is reported", { skip: WORKER_SWAP_SKIP }, async () => {
  const app = await devApp({ entry: THREAD_ENTRY });
  process.env[DEV_ENTRIES_ENV] = JSON.stringify({ job: app.file });
  const worker = spawnWorker({
    entry: "job",
    url: "unused.js",
    workerData: {
      tag: "t"
    }
  });
  try {
    const ask = async () => {
      const reply = once(worker, "message");
      worker.postMessage("go");
      const [message] = await within({
        promise: reply,
        what: "a reply"
      });
      return message;
    };
    assert.equal(await ask(), "t/v1:1");
    const rolledBack = nextEvent({
      subscribe: onDevSwapRolledBack,
      what: "the rollback"
    });
    writeFileSync(app.counter, "export function next( {\n");
    const rollback = await rolledBack;
    assert.ok(rollback.error.message.length > 0);
    assert.equal(await ask(), "t/v1:2");
    const swapped = nextEvent({
      subscribe: onDevSwap,
      what: "the swap after the fix"
    });
    // A person saves again after reading the error, not in the same instant
    await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
    writeFileSync(app.counter, COUNTER_V2);
    await swapped;
    assert.equal(await ask(), "t/v2:3");
  } finally {
    await worker.terminate();
    delete process.env[DEV_ENTRIES_ENV];
    await app.close();
  }
});

test("a dev child process swaps a saved file and keeps running", { skip: WORKER_SWAP_SKIP }, async () => {
  const app = await devApp({ entry: PROCESS_ENTRY });
  const child = spawnEntryProcess({
    entry: "host",
    url: "unused.js",
    env: {
      ...process.env,
      [DEV_ENTRIES_ENV]: JSON.stringify({ host: app.file })
    }
  });
  try {
    let output = "";
    child.stdout?.on("data", chunk => {
      output += String(chunk);
    });
    const ask = async (expected: string) => {
      child.stdin?.write("go\n");
      await within({
        what: expected,
        promise: new Promise<void>(resolve => {
          const poll = setInterval(() => {
            if (output.includes(expected)) {
              clearInterval(poll);
              resolve();
            }
          }, SETTLE_MILLISECONDS / 10);
        })
      });
    };
    await ask("v1:1\n");
    const swapped = nextEvent({
      subscribe: onDevSwap,
      what: "the swap report"
    });
    writeFileSync(app.counter, COUNTER_V2);
    await swapped;
    await ask("v2:2\n");
    assert.equal(child.exitCode, null);
  } finally {
    child.kill();
    await app.close();
  }
});

// Like an app's background: its `main` never returns, so its import never
// resolves, and a throw after a swap must not end it
const LASTING_ENTRY = "import { next } from './counter.ts';\nprocess.stdin.on('data', line => {\n  if (String(line).startsWith('throw')) {\n    setTimeout(() => { throw new Error('thrown after the swap'); });\n    return;\n  }\n  process.stdout.write(`${next()}\\n`);\n});\nawait new Promise(() => {});\n";

test("a dev child process whose entry never returns survives a throw after a swap", { skip: WORKER_SWAP_SKIP }, async () => {
  const app = await devApp({ entry: LASTING_ENTRY });
  const child = spawnEntryProcess({
    entry: "host",
    url: "unused.js",
    env: {
      ...process.env,
      [DEV_ENTRIES_ENV]: JSON.stringify({ host: app.file })
    },
    stdio: ["pipe", "pipe", "ignore"]
  });
  try {
    let output = "";
    child.stdout?.on("data", chunk => {
      output += String(chunk);
    });
    const ask = async ({ line, expected }: {
      readonly line: string;
      readonly expected: string;
    }) => {
      child.stdin?.write(line);
      await within({
        what: expected,
        promise: new Promise<void>(resolve => {
          const poll = setInterval(() => {
            if (output.includes(expected)) {
              clearInterval(poll);
              resolve();
            }
          }, SETTLE_MILLISECONDS / 10);
        })
      });
    };
    await ask({
      line: "go\n",
      expected: "v1:1\n"
    });
    const swapped = nextEvent({
      subscribe: onDevSwap,
      what: "the swap report"
    });
    writeFileSync(app.counter, COUNTER_V2);
    await swapped;
    child.stdin?.write("throw\n");
    await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
    await ask({
      line: "go\n",
      expected: "v2:2\n"
    });
    assert.equal(child.exitCode, null);
  } finally {
    child.kill();
    await app.close();
  }
});

test("a dev worker that cannot reach a dev module server runs the source and reports the limit", { skip: WORKER_SWAP_SKIP }, async () => {
  const { root, file } = appWith("import { parentPort } from 'node:worker_threads'; parentPort.postMessage('v1');");
  process.env[DEV_ENTRIES_ENV] = JSON.stringify({ lonely: file });
  const worker = spawnWorker({
    entry: "lonely",
    url: "unused.js"
  });
  try {
    const [message] = await within({
      promise: once(worker, "message"),
      what: "the source worker"
    });
    assert.equal(message, "v1");
    assert.equal(devRegistry().unswappable.some(({ subject }) => subject === "lonely worker"), true);
  } finally {
    devRegistry().unswappable.length = 0;
    await worker.terminate();
    delete process.env[DEV_ENTRIES_ENV];
    rmSync(root, { recursive: true });
  }
});

test("a dev worker whose line to the module server never connects says why and runs its bundle", { skip: WORKER_SWAP_SKIP }, async () => {
  const { root, file } = appWith("import { parentPort } from 'node:worker_threads'; parentPort.postMessage('source');");
  const bundled = path.join(root, "bundled.mjs");
  writeFileSync(bundled, "import { parentPort, workerData } from 'node:worker_threads'; parentPort.on('message', message => parentPort.postMessage(`bundle:${workerData.tag}:${message}`));");
  process.env[DEV_ENTRIES_ENV] = JSON.stringify({ stranded: file });
  // A dev run that has ended: its pipe is gone
  process.env[DEV_MODULE_SERVER_ENV] = modulePipeName();
  const logged: DevLogEntry[] = [];
  const stopLog = onDevLog(entry => logged.push(entry));
  const worker = spawnWorker({
    entry: "stranded",
    url: new URL(`file:///${bundled.replaceAll("\\", "/")}`),
    workerData: {
      tag: "t"
    }
  });
  try {
    const reply = once(worker, "message");
    worker.postMessage("go");
    const [message] = await within({
      promise: reply,
      what: "the bundle's reply"
    });
    assert.equal(message, "bundle:t:go");
    const [entry] = logged;
    assert.equal(entry?.reason, DevRunIgnored.WORKER_FELL_BACK);
    assert.match(entry.message, /stranded worker runs its bundle: the line to the dev module server closed/u);
  } finally {
    stopLog();
    await worker.terminate();
    delete process.env[DEV_ENTRIES_ENV];
    delete process.env[DEV_MODULE_SERVER_ENV];
    rmSync(root, { recursive: true });
  }
});
