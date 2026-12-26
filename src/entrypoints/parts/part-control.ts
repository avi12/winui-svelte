import { partsRegistry } from "./part-group.ts";
import { listParts, runPendingPart } from "./sync-parts.ts";
import { DEV_CONTROL_VARIABLE, PartControlCommand } from "#src/dev/kernel/protocol.js";
import { createServer } from "node:net";
import { threadId } from "node:worker_threads";
import { z } from "zod";

const requestSchema = z.object({
  command: z.enum([PartControlCommand.LIST, PartControlCommand.RUN]),
  name: z.string().optional()
});

async function answerOf(line: string) {
  const parsed = requestSchema.safeParse(JSON.parse(line));
  if (!parsed.success) {
    return { error: "not a request of winui part" };
  }

  const { command, name } = parsed.data;
  if (command === PartControlCommand.LIST) {
    return { parts: listParts() };
  }

  if (name === undefined) {
    return { error: "run needs the name of a part" };
  }

  return { outcome: await runPendingPart(name) };
}

/**
 * Serves `winui part` from this process: a named pipe under the name the dev
 * kernel published, one JSON line in and one out. Does nothing outside
 * `winui dev` or startDev, which publish that name, and only once per process.
 */
export function serveControl() {
  const prefix = process.env[DEV_CONTROL_VARIABLE];
  const registry = partsRegistry();
  if (prefix === undefined || registry.isServingControl === true) {
    return;
  }

  registry.isServingControl = true;
  const server = createServer(socket => {
    let received = "";
    socket.setEncoding("utf8");
    socket.on("error", () => socket.destroy());
    socket.on("data", (chunk: string) => {
      received += chunk;

      if (!received.includes("\n")) {
        return;
      }

      answerOf(received.trim())
        .catch((error: unknown) => ({ error: error instanceof Error ? error.message : String(error) }))
        .then(answer => socket.end(`${JSON.stringify(answer)}\n`))
        .catch(() => socket.destroy());
    });
  });
  server.on("error", () => undefined);
  server.listen(`${prefix}-${process.pid}-${threadId}`);
  server.unref();
}
