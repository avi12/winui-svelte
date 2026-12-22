import { signatureStatus } from "./native.ts";
import { Subsystem, subsystemOf } from "./pe-image.ts";
import { buildApp } from "#src/vite/build.js";
import { isBun } from "#src/runtime/runtime-engine.js";
import { DpiAwareness } from "#src/window/display/dpi-awareness.js";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

// Builds a small app into an executable and runs it, from a folder with a space
// in its path and with another current folder: once with the Node that runs
// this file, and once with the node.exe the variable names, which is how the
// route of Node 24 (no `--build-sea`) is covered on a machine with a newer one.

const NODE_VARIABLE = "WINUI_SVELTE_EXECUTABLE_NODE";
const TIMEOUT_MILLISECONDS = 120_000;
const ORIGIN = "chrome-extension://abcdefghijklmnop/";
const DPI_MODULE = path.join(import.meta.dirname, "..", "..", "window", "display", "dpi-awareness.ts");

const MAIN = `import { processDpiAwareness } from ${JSON.stringify(DPI_MODULE)};
import { Worker } from "node:worker_threads";
await new Promise(resolve => setTimeout(resolve, 1));
if (process.argv.includes("--echo")) {
  process.stdin.pipe(process.stdout);
} else if (process.argv.includes("--selftest")) {
  const worker = new Worker(new URL("worker.js", import.meta.url));
  worker.on("message", answer => console.log(JSON.stringify({ answer, dpi: processDpiAwareness(), arguments: process.argv.slice(2) })));
} else {
  process.exitCode = 3;
}`;
const WORKER = `import { parentPort } from "node:worker_threads";
await null;
parentPort?.postMessage("from the worker");`;
const HOST = `let received = "";
process.stdin.on("data", chunk => { received += chunk; });
process.stdin.on("end", () => console.log("host " + process.argv[2] + " " + received));`;
const MANIFEST = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1">
    <application>
      <supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}"/>
    </application>
  </compatibility>
  <application xmlns="urn:schemas-microsoft-com:asm.v3">
    <windowsSettings>
      <dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2</dpiAwareness>
    </windowsSettings>
  </application>
</assembly>`;

function writeApp(root: string) {
  mkdirSync(root);
  for (const [name, text] of Object.entries({
    "main.ts": MAIN,
    "worker.ts": WORKER,
    "host.ts": HOST,
    "app.manifest": MANIFEST
  })) {
    writeFileSync(path.join(root, name), text);
  }
}

function build({ root, nodeExecutable = process.execPath, entry }: {
  root: string;
  nodeExecutable?: string;
  entry?: string;
}) {
  return buildApp({
    root,
    entries: {
      main: path.join(root, "main.ts"),
      worker: path.join(root, "worker.ts"),
      host: path.join(root, "host.ts")
    },
    outDirectory: path.join(root, "out"),
    executable: {
      fileName: "my app.exe",
      nodeExecutable,
      manifest: "app.manifest",
      hostModes: [{
        argumentPrefix: "chrome-extension://",
        entry: "host"
      }],
      ...entry !== undefined && {
         entry 
      }
    }
  });
}

function withRoot(use: (root: string) => Promise<void>) {
  return async () => {
    const folder = mkdtempSync(path.join(tmpdir(), "single executable-"));
    const root = path.join(folder, "my app");
    writeApp(root);
    try {
      await use(root);
    } finally {
      rmSync(folder, {
        recursive: true,
        force: true,
        maxRetries: 5
      });
    }
  };
}

function runExecutable({ executable, userArguments, input = "" }: {
  executable: string;
  userArguments: string[];
  input?: string;
}) {
  const { status, stdout, stderr } = spawnSync(executable, userArguments, {
    cwd: tmpdir(),
    encoding: "utf8",
    input,
    timeout: TIMEOUT_MILLISECONDS,
    windowsHide: true
  });
  assert.equal(stderr, "");
  return {
    status,
    output: stdout.trim()
  };
}

for (const [name, nodeExecutable] of [
  ["this Node", isBun() ? undefined : process.execPath],
  [`the Node ${NODE_VARIABLE} names`, process.env[NODE_VARIABLE]]
] as const) {
  test(
    `an app built with ${name} runs as its own executable`, {
    skip: nodeExecutable === undefined,
    timeout: TIMEOUT_MILLISECONDS
  }, withRoot(async root => {
    const files = await build({
      root,
      ...nodeExecutable !== undefined && {
         nodeExecutable 
      }
    });
    assert.deepEqual(files.slice(-2), ["my app.exe", "import-entry.cjs"]);
    const executable = path.join(root, "out", "my app.exe");
    assert.equal(subsystemOf(readFileSync(executable)), Subsystem.GUI);
    assert.notEqual(signatureStatus(executable), 0);

    const checked = runExecutable({
      executable,
      userArguments: ["--selftest", "two words"]
    });
    assert.equal(checked.status, 0);
    assert.deepEqual(JSON.parse(checked.output), {
      answer: "from the worker",
      dpi: DpiAwareness.perMonitorV2,
      arguments: ["--selftest", "two words"]
    });
    assert.deepEqual(
      runExecutable({
      executable,
      userArguments: ["--echo"],
      input: "x"
    }), {
      status: 0,
      output: "x"
    }
    );
    assert.deepEqual(
      runExecutable({
      executable,
      userArguments: [ORIGIN, "--parent-window=0"],
      input: "hello"
    }), {
      status: 0,
      output: `host ${ORIGIN} hello`
    }
    );
    assert.deepEqual(
      runExecutable({
      executable,
      userArguments: [path.join(root, "out", "host.js"), "started by the app"],
      input: "hello"
    }), {
      status: 0,
      output: "host started by the app hello"
    }
    );
  })
  );
}

test(
  "an entry the build does not write is refused by name", withRoot(async root => {
  await assert.rejects(
          build({
    root,
    entry: "mian"
  }), /names the entry "mian", which this build did not write; it wrote main\.js, worker\.js, host\.js/u
        );
})
);
