import type { MessagePort } from "node:worker_threads";
import type { HotChannel, HotChannelClient, HotPayload } from "vite";
import { z } from "zod";

// What a runner sends: its module fetches (Vite's invoke, whose arguments
// may be undefined: a structured clone keeps that, JSON would not) and its log
// lines. This is Vite's own protocol over a port, not the wire's JSON.
const fetchOptionsSchema = z.object({
  cached: z.boolean().optional(),
  startOffset: z.number().optional(),
  isRevalidation: z.boolean().optional()
});
const invokeSchema = z.object({
  id: z.string(),
  name: z.string(),
  data: z.array(z.union([z.string(), z.undefined(), fetchOptionsSchema]))
});
const customPayloadSchema = z.object({
  type: z.literal("custom"),
  event: z.string(),
  data: z.union([z.string(), invokeSchema])
});

type RunnerData = z.infer<typeof customPayloadSchema>["data"];
type Listener = (data: RunnerData, client: HotChannelClient) => void;

// The listeners a hot channel keeps for what its runners send
function runnerListeners() {
  const listeners = new Map<string, Set<Listener>>();
  return {
    receive({ message, client }: {
      readonly message: unknown;
      readonly client: HotChannelClient;
    }) {
      const payload = customPayloadSchema.safeParse(message);
      if (!payload.success) {
        return;
      }

      for (const listener of listeners.get(payload.data.event) ?? []) {
        listener(payload.data.data, client);
      }
    },
    on(event: string, listener: Listener) {
      const forEvent = listeners.get(event) ?? new Set();
      forEvent.add(listener);
      listeners.set(event, forEvent);
    },
    off(event: string, listener: Listener) {
      listeners.get(event)?.delete(listener);
    }
  };
}

type Subscribe = (port: MessagePort) => void;

/**
 * The runners an environment serves, each on a port. They outlive a channel,
 * since a server that restarts itself opens a new channel on the same runners.
 *
 * @param first - The port whose listener keeps the process alive (the window
 * `startDev` opens), or `undefined` when there is none.
 * @returns The runners.
 */
export function runnerClients(first?: MessagePort) {
  const ports = new Set<MessagePort>(first === undefined ? [] : [first]);
  let subscribe: Subscribe | undefined;
  return {
    ports,
    /** Whether a listener on `port` may keep the process alive. */
    isHeld: (port: MessagePort) => port === first,
    /** Serves one more runner on `port`, until the port closes; it does not keep the process alive. */
    attach(port: MessagePort) {
      ports.add(port);
      port.once("close", () => ports.delete(port));
      subscribe?.(port);
    },
    post(message: unknown) {
      for (const port of ports) {
        port.postMessage(message);
      }
    },
    /** The channel that listens now; it hears each runner that attaches after. */
    follow(next: Subscribe | undefined) {
      subscribe = next;
    }
  };
}

/** The runners `runnerClients` made. */
export type RunnerClients = ReturnType<typeof runnerClients>;

/**
 * Vite's hot channel for an environment whose runners are on ports: what a
 * runner sends arrives as custom events (module fetches among them) and is
 * answered to that runner; an update goes to every runner, and one ignores a
 * file it never loaded.
 *
 * @param options - The runners, what a payload goes through on its way out,
 *   what takes a message that is not the runner's own, and what to do on a (re)listen.
 * @returns The channel, for one environment of one server.
 */
export function runnerChannel({ clients, send = clients.post, isTaken = () => false, onListen }: {
  readonly clients: RunnerClients;
  readonly send?: (payload: HotPayload) => void;
  readonly isTaken?: (message: unknown) => boolean;
  readonly onListen: () => void;
}) {
  const listeners = runnerListeners();
  const receivers = new Map<MessagePort, (message: unknown) => void>();
  function subscribe(port: MessagePort) {
    const client: HotChannelClient = {
      send: payload => port.postMessage(payload)
    };
    function receive(message: unknown) {
      if (!isTaken(message)) {
        listeners.receive({
          message,
          client
        });
      }
    }

    receivers.set(port, receive);
    port.on("message", receive);
    port.once("close", () => receivers.delete(port));

    if (!clients.isHeld(port)) {
      port.unref();
    }
  }

  const channel: HotChannel = {
    // Only this process can reach a port, and through the pipe only this user's processes.
    skipFsCheck: true,
    send,
    on: listeners.on,
    off: listeners.off,
    listen() {
      for (const port of clients.ports) {
        subscribe(port);
      }

      clients.follow(subscribe);
      onListen();
    },
    // A server that restarts itself (a changed config) closes the old channel and
    // opens a new one on the same runners, so closing only stops listening. The
    // ports are their owners' to close.
    close() {
      clients.follow(undefined);
      for (const [port, receive] of receivers) {
        port.off("message", receive);
      }

      receivers.clear();
    }
  };
  return channel;
}
