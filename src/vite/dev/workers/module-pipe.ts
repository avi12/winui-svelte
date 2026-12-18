import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { Socket } from "node:net";
import { connect, createServer } from "node:net";
import { deserialize, serialize } from "node:v8";
import type { MessagePort } from "node:worker_threads";
import { MessageChannel } from "node:worker_threads";
import { z } from "zod";

/** The module server's environments a pipe connection can ask for: the threads' (`loadThreadModule`) or the dev workers'. */
export const ModuleEnvironmentName = {
  WINDOW: "window",
  WORKER: "worker"
} as const;
/** One of the values of `ModuleEnvironmentName`. */
export type ModuleEnvironmentName = typeof ModuleEnvironmentName[keyof typeof ModuleEnvironmentName];

const PIPE_PREFIX = "\\\\.\\pipe\\winui-svelte-dev-";

/**
 * A new pipe name for one dev run's module server.
 *
 * @returns The name (`\\.\pipe\winui-svelte-dev-<uuid>`).
 */
export function modulePipeName() {
  return `${PIPE_PREFIX}${randomUUID()}`;
}

// A connection's first message names the environment it asks for
const helloSchema = z.object({
  environment: z.enum([ModuleEnvironmentName.WINDOW, ModuleEnvironmentName.WORKER])
});

// Each message is its length, then its structured-clone bytes: Vite's invoke
// arguments may be undefined, which JSON would turn into null
const LENGTH_BYTES = 4;

function framed(message: unknown) {
  const body = serialize(message);
  const head = Buffer.alloc(LENGTH_BYTES);
  head.writeUInt32LE(body.length);
  return Buffer.concat([head, body]);
}

function nextFrame(buffer: Buffer) {
  const hasHead = buffer.length >= LENGTH_BYTES;
  if (!hasHead) {
    return undefined;
  }

  const end = LENGTH_BYTES + buffer.readUInt32LE(0);
  const hasBody = buffer.length >= end;
  if (!hasBody) {
    return undefined;
  }

  return {
    message: deserialize(buffer.subarray(LENGTH_BYTES, end)),
    rest: buffer.subarray(end)
  };
}

function readFrames({ socket, receive }: { readonly socket: Socket; readonly receive: (message: unknown) => void }) {
  let pending: Buffer = Buffer.alloc(0);
  socket.on("data", chunk => {
    pending = Buffer.concat([pending, chunk]);
    let next = nextFrame(pending);
    while (next !== undefined) {
      receive(next.message);
      pending = next.rest;
      next = nextFrame(pending);
    }
  });
}

// The port's messages go out on the socket; when one ends, so does the other.
// Neither keeps the process alive: the runner's own line does while it waits
function join({ port, socket }: { readonly port: MessagePort; readonly socket: Socket }) {
  port.on("message", message => socket.write(framed(message)));
  socket.once("close", () => port.close());
  port.once("close", () => socket.destroy());
  port.unref();
}

/**
 * Serves the dev module server on a named pipe, so that an app the dev run
 * did not start (an installed app the OS opened) reaches it: its threads'
 * module runners (`loadThreadModule`) the window environment, its
 * `spawnWorker` and `spawnEntryProcess` the workers' one. The pipe takes the
 * default security of a named pipe: only this user's processes can write to it.
 *
 * @param name - The pipe (`\.\pipe\...`).
 * @param open - Opens one line to the environment a connection asks for.
 * @returns A function that stops serving and ends the open lines.
 */
export async function serveModulePipe({ name, open }: {
  readonly name: string;
  readonly open: (environment: ModuleEnvironmentName) => MessagePort;
}) {
  const sockets = new Set<Socket>();
  const server = createServer(socket => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    socket.on("error", () => socket.destroy());
    socket.unref();
    let port: MessagePort | undefined;
    readFrames({
      socket,
      receive(message) {
        if (port !== undefined) {
          port.postMessage(message);
          return;
        }

        const hello = helloSchema.safeParse(message);
        if (!hello.success) {
          socket.destroy();
          return;
        }

        port = open(hello.data.environment);
        join({
          port,
          socket
        });
      }
    });
  });
  server.listen(name);
  await once(server, "listening");
  server.unref();
  return async () => {
    const closed = once(server, "close");
    server.close();
    for (const socket of sockets) {
      socket.destroy();
    }

    await closed;
  };
}

/**
 * Opens a line to the dev module server of another process over its pipe.
 *
 * @param name - The pipe the dev run published (`WINUI_DEV_MODULE_SERVER`).
 * @param environment - Which environment's runner the line serves.
 * @returns The line's port; it closes if the pipe cannot be reached.
 */
export function connectModulePipe({ name, environment }: { readonly name: string; readonly environment: ModuleEnvironmentName }) {
  const line = new MessageChannel();
  const socket = connect(name);
  socket.once("error", error => process.stderr.write(`dev: the module server's pipe ${name} failed: ${error.message}\n`));
  socket.write(framed({ environment }));
  socket.unref();
  readFrames({
    socket,
    receive: message => line.port1.postMessage(message)
  });
  join({
    port: line.port1,
    socket
  });
  return line.port2;
}
