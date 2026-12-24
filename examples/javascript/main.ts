import path from "node:path";
import { Worker } from "node:worker_threads";
import { initWindowsAppSdk } from "winui-svelte/bootstrap";

// The latest JavaScript in a built app (test/app/javascript.test.ts): this is the host, built beside window.ts. It
// prints what the window reports, one JSON line each.

initWindowsAppSdk();
process.stdout.write(`pid ${process.pid}\n`);

const worker = new Worker(path.join(import.meta.dirname, "window.js"));
worker.on("message", message => process.stdout.write(`${JSON.stringify(message)}\n`));
worker.on("error", error => {
  process.stderr.write(`${error.stack ?? String(error)}\n`);
  process.exitCode = 1;
});
worker.on("exit", code => process.exit(process.exitCode ?? code));
