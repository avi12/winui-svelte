import type { ChildProcess } from "node:child_process";
import type { MessagePort } from "node:worker_threads";
import type { Peer } from "./link.ts";
import { isBun } from "#src/runtime/runtime-engine.js";

/** Marks the messages of the dev line on a child's IPC channel, which the entry may use for its own. */
const IPC_TAG = "winui:dev";

function untagged(message: unknown) {
  const isTagged = typeof message === "object" && message !== null && IPC_TAG in message;
  return isTagged ? message[IPC_TAG] : undefined;
}

/** A line over a `MessagePort`: a dev worker thread's, or the owner's end of it. */
export function portPeer(port: MessagePort) {
  const peer: Peer = {
    send: message => port.postMessage(message),
    listen(handler) {
      port.on("message", handler);
      port.unref();
    },
    hold(isHeld) {
      if (isHeld) {
        port.ref();
      } else {
        port.unref();
      }
    }
  };
  return peer;
}

/** The child process's end of the line, over its IPC channel; `undefined` without one. */
export function parentPeer() {
  const { channel } = process;
  if (process.send === undefined || channel === undefined) {
    return undefined;
  }

  const peer: Peer = {
    send: message => process.send?.({ [IPC_TAG]: message }),
    listen(handler) {
      process.on("message", message => {
        const inner = untagged(message);
        if (inner !== undefined) {
          handler(inner);
        }
      });
      // Adding a listener holds the process open
      channel.unref();
    },
    hold(isHeld) {
      if (isHeld) {
        channel.ref();
      } else {
        channel.unref();
      }
    }
  };
  return peer;
}

/** The owner's end of the line to a child process it started with an IPC channel. */
export function childPeer(child: ChildProcess) {
  const peer: Peer = {
    send(message) {
      if (child.connected) {
        child.send({ [IPC_TAG]: message });
      }
    },
    listen(handler) {
      child.on("message", message => {
        const inner = untagged(message);
        if (inner !== undefined) {
          handler(inner);
        }
      });
      holdChannel({
        child,
        isHeld: false
      });
    },
    hold(isHeld) {
      holdChannel({
        child,
        isHeld
      });
    }
  };
  return peer;
}

// Whether the IPC channel keeps this process alive. Bun's channel has no ref or
// unref, so under Bun the channel is left as it is.
function holdChannel({ child, isHeld }: {
  child: ChildProcess;
  isHeld: boolean;
}) {
  if (isBun()) {
    return;
  }

  if (isHeld) {
    child.channel?.ref();
    return;
  }

  child.channel?.unref();
}
