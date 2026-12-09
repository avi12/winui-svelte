// The worker of custom-child.ts: the apartment first, then the app through the module server.
import { createWindowModuleRunner } from "#src/vite/dev/runner.js";
import { runOnUiThread } from "#src/window/bootstrap/thread.js";
import { MessagePort, workerData } from "node:worker_threads";
import { z } from "zod";

const dataSchema = z.object({
  modules: z.instanceof(MessagePort),
  reports: z.instanceof(MessagePort),
  hostAssembly: z.string(),
  entry: z.string()
});

await runOnUiThread(async () => {
  const { modules, reports, hostAssembly, entry } = dataSchema.parse(workerData);
  globalThis.reportToTest = message => reports.postMessage(message);
  const { runner } = createWindowModuleRunner(modules);
  const { start } = await runner.import<{ start(hostAssembly: string): Promise<void> }>(entry);
  await start(hostAssembly);
});
