import { startModuleServer } from "#src/vite/dev/server.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import path from "node:path";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { MessageChannel, Worker } from "node:worker_threads";

// Runs an example in a real WinUI window, on a worker (the window's thread
// is the worker's, not the main thread's), its modules served by Vite.
//
//   bun \
//     examples/harness/launch.ts <entry> [--name value ...]
//
// <entry> is a module of the package (examples/lists/main.ts) exporting
// `start(host)`. The first line on stdout is `pid <n>`, then a `runtime` report
// (which way the Windows App SDK started, where WebView2 keeps its profile);
// then every message the example reports, one JSON object per line. Each line on stdin is a command
// for the example. The process ends when the window closes or stdin does.

const WINDOWS_APP_SDK_MAJOR = 2;
const WINDOWS_APP_SDK_MINOR = 2;
const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..");

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    rows: {
      type: "string"
    },
    backdrop: {
      type: "string"
    },
    view: {
      type: "string"
    },
    selection: {
      type: "string"
    },
    key: {
      type: "string"
    },
    file: {
      type: "string"
    },
    hidden: {
      type: "string"
    },
    ownFolders: {
      type: "string"
    },
    first: {
      type: "string"
    },
    second: {
      type: "string"
    },
    stateKey: {
      type: "string"
    },
    target: {
      type: "string"
    },
    software: {
      type: "string"
    },
    "host-process": {
      type: "string"
    }
  }
});
const ENTRY = positionals[0];
const IS_ENTRY_MISSING = ENTRY === undefined;
if (IS_ENTRY_MISSING) {
  throw new Error("name the example's entry module, relative to the package");
}

const runtime = initWindowsAppSdk({
  major: WINDOWS_APP_SDK_MAJOR,
  minor: WINDOWS_APP_SDK_MINOR,
  folders: [path.join(PACKAGE_ROOT, ".winapp", "bin", process.arch)],
  ...values.ownFolders === "true" ? { webViewUserDataFolder: false } : {}
});
process.stdout.write(`pid ${process.pid}\n`);
process.stdout.write(
  `${JSON.stringify({
    kind: "runtime",
    runtime: runtime.runtime,
    webViewUserDataFolder: process.env["WEBVIEW2_USER_DATA_FOLDER"] ?? ""
  })}\n`
);

const modules = new MessageChannel();
const link = new MessageChannel();
const server = await startModuleServer({
  root: PACKAGE_ROOT,
  configFile: path.join(import.meta.dirname, "vite.config.ts"),
  port: modules.port1
});
const worker = new Worker(new URL("worker.ts", import.meta.url), {
  argv: process.argv.slice(2),
  workerData: {
    modules: modules.port2,
    link: link.port2,
    entry: `/${ENTRY}`,
    options: values
  },
  transferList: [modules.port2, link.port2]
});
link.port1.on("message", message => {
  process.stdout.write(`${JSON.stringify(message)}\n`);
});
// A byte order mark opens the first line from a Windows PowerShell host.
const byteOrderMark = /^﻿/u;
createInterface({ input: process.stdin }).on("line", line => {
  const command = line.replace(byteOrderMark, "").trim();
  const isCommandWritten = command.length > 0;
  if (isCommandWritten) {
    link.port1.postMessage(JSON.parse(command));
  }
}).on("close", () => {
  link.port1.postMessage({ cmd: "close" });
});
worker.on("error", error => {
  process.stderr.write(`${error.stack ?? String(error)}\n`);
  process.exitCode = 1;
});
worker.on("exit", async code => {
  await server.close();
  process.exit(process.exitCode ?? code);
});
