// A process of its own for custom-controls.test.ts: arguments are the C# host and the app's folder.
// Its reports are JSON lines on stdout.
import { startModuleServer } from "#src/vite/dev/server.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import { armDotnetExit } from "#src/dotnet/loading/main.js";
import { fileURLToPath } from "node:url";
import { inspect } from "node:util";
import { MessageChannel, Worker } from "node:worker_threads";

const [hostAssembly, folder] = process.argv.slice(2);
if (hostAssembly === undefined || folder === undefined) {
  throw new Error("pass the host assembly and the app's folder");
}

armDotnetExit();
initWindowsAppSdk();
const modules = new MessageChannel();
const reports = new MessageChannel();
await startModuleServer({
  root: folder,
  configFile: fileURLToPath(new URL("../../../examples/harness/vite.config.ts", import.meta.url)),
  port: modules.port1
});
const worker = new Worker(new URL("custom-worker.ts", import.meta.url), {
  workerData: {
    modules: modules.port2,
    reports: reports.port2,
    hostAssembly,
    entry: `${folder}/custom-main.ts`
  },
  transferList: [modules.port2, reports.port2]
});
reports.port1.on("message", message => process.stdout.write(`${JSON.stringify(message)}\n`));
worker.once("error", error => {
  process.stderr.write(`${inspect(error)}\n`);
  process.exit(1);
});
