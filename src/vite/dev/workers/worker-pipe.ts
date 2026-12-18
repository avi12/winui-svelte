import { once } from "node:events";
import type { Socket } from "node:net";
import { connect, createServer } from "node:net";
import { deserialize, serialize } from "node:v8";
import type { MessagePort } from "node:worker_threads";
import { MessageChannel } from "node:worker_threads";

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

// The port and the socket carry each other's messages; when one ends, so
// does the other. Neither keeps the process alive: the dev worker's own
// line does while its runner waits
function bridge({ port, socket }: { readonly port: MessagePort; readonly socket: Socket }) {
  let pending: Buffer = Buffer.alloc(0);
  socket.on("data", chunk => {
    pending = Buffer.concat([pending, chunk]);
    let next = nextFrame(pending);
    while (next !== undefined) {
      port.postMessage(next.message);
      pending = next.rest;
      next = nextFrame(pending);
    }
  });
  port.on("message", message => socket.write(framed(message)));
  socket.once("close", () => port.close());
  port.once("close", () => socket.destroy());
  port.unref();
  socket.unref();
}

/**
 * Serves the dev module server's worker environment on a named pipe, so that
 * an app the dev run did not start (an installed app the OS opened) reaches
 * it from `spawnWorker` and `spawnEntryProcess`. The pipe takes the default
 * security of a named pipe: only this user's processes can write to it.
 *
 * @param name - The pipe (`\\.\pipe\...`).
 * @param open - Opens one line to the worker environment for each connection.
 * @returns A function that stops serving and ends the open lines.
 */
export async function serveWorkerPipe({ name, open }: { readonly name: string; readonly open: () => MessagePort }) {
  const sockets = new Set<Socket>();
  const server = createServer(socket => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    bridge({
      port: open(),
      socket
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
 * @returns The line's port; it closes if the pipe cannot be reached.
 */
export function connectWorkerPipe(name: string) {
  const line = new MessageChannel();
  const socket = connect(name);
  socket.once("error", error => process.stderr.write(`dev: the module server's pipe ${name} failed: ${error.message}\n`));
  bridge({
    port: line.port1,
    socket
  });
  return line.port2;
}
