import type { ClientHandoff, ClientKind } from "./protocol.ts";
import type { MessagePort } from "node:worker_threads";
import { MessageChannel } from "node:worker_threads";

/**
 * The kernel's side of every runner's line (the window's thread, each dev
 * worker, each process on the module pipe). A runner's port stays with the
 * kernel for the whole run; the generation that serves it gets a line of its
 * own to each runner, which is made anew at each switch. A request the old
 * generation had not answered is sent again to the new one, once, and a late
 * message of the old one is dropped, so a runner never sees two answers.
 */
const INVOKE_EVENT = "vite:invoke";
const REQUEST_PREFIX = "send:";
const RESPONSE_PREFIX = "response:";

/** Where the switchboard hands each runner's line: the generation that serves now. */
interface SwitchboardBackend {
  /** Serves one runner on `port`, until the port closes. */
  attach(client: ClientHandoff): void;
}

interface Client {
  readonly clientId: number;
  readonly environment: ClientKind;
  readonly port: MessagePort;
  /** Requests sent to the backend that are not answered yet, by the id they were sent with. */
  readonly unanswered: Map<string, unknown>;
  line?: MessagePort | undefined;
  /** What listens to the runner's port, until the client is forgotten. */
  listener?: ((message: unknown) => void) | undefined;
}

// What a Vite invoke message carries; anything else is not one
function invokeData(message: unknown) {
  if (typeof message !== "object" || message === null) {
    return undefined;
  }

  return "event" in message && message.event === INVOKE_EVENT && "data" in message ? message.data : undefined;
}

// The id of a Vite invoke message that starts with `prefix`; the rest is the id it shares with its answer
function invokeId({ message, prefix }: {
  readonly message: unknown;
  readonly prefix: string;
}) {
  const data = invokeData(message);
  const id: unknown = typeof data === "object" && data !== null && "id" in data ? data.id : undefined;
  return typeof id === "string" && id.startsWith(prefix) ? id.slice(prefix.length) : undefined;
}

/**
 * Makes a switchboard.
 *
 * @returns `addClient` (a runner's port: it stays this side's), `openLink` (a new
 * line for a process that connects, whose other end is returned), `switchTo`, the
 * backend that serves from now on, and `close`.
 */
export function createSwitchboard() {
  const clients = new Map<number, Client>();
  let backend: SwitchboardBackend | undefined;
  let counter = 0;

  function connect(client: Client) {
    if (backend === undefined) {
      return;
    }

    client.line?.removeAllListeners("message");
    client.line?.close();
    const channel = new MessageChannel();
    const { port1: line, port2: generationPort } = channel;
    client.line = line;
    line.unref();
    line.on("message", (message: unknown) => {
      const answered = invokeId({
        message,
        prefix: RESPONSE_PREFIX
      });
      if (answered !== undefined) {
        client.unanswered.delete(answered);
      }

      client.port.postMessage(message);
    });
    backend.attach({
      clientId: client.clientId,
      environment: client.environment,
      port: generationPort
    });
    // Sent after the line is attached, so the new generation answers each exactly once
    for (const request of client.unanswered.values()) {
      line.postMessage(request);
    }
  }

  function forget(client: Client) {
    if (client.listener !== undefined) {
      client.port.off("message", client.listener);
    }

    client.line?.removeAllListeners("message");
    client.line?.close();
    clients.delete(client.clientId);
  }

  function addClient({ port, environment }: {
    readonly port: MessagePort;
    readonly environment: ClientKind;
  }) {
    counter += 1;
    const client: Client = {
      clientId: counter,
      environment,
      port,
      unanswered: new Map()
    };
    clients.set(client.clientId, client);
    client.listener = (message: unknown) => {
      const asked = invokeId({
        message,
        prefix: REQUEST_PREFIX
      });
      if (asked !== undefined) {
        client.unanswered.set(asked, message);
      }

      client.line?.postMessage(message);
    };
    port.on("message", client.listener);
    port.once("close", () => forget(client));
    // The run's own threads keep the process alive, never a runner's idle line
    port.unref();
    connect(client);
    return client.clientId;
  }

  return {
    /** Serves the runner whose port this is; the port stays this side's. */
    addClient,
    /** A line for a process that connects (the module pipe): the port to write its messages to and read the server's from. */
    openLink(environment: ClientKind) {
      const channel = new MessageChannel();
      addClient({
        port: channel.port1,
        environment
      });
      return channel.port2;
    },
    /** Serves every runner from `next` from now on; the previous backend's lines are closed. */
    switchTo(next: SwitchboardBackend) {
      backend = next;
      for (const client of clients.values()) {
        connect(client);
      }

      return clients.size;
    },
    /** How many runners are served. */
    count() {
      return clients.size;
    },
    /** Ends every line; the runners' own ports are left to their owners. */
    close() {
      for (const client of clients.values()) {
        forget(client);
      }

      backend = undefined;
    }
  };
}

