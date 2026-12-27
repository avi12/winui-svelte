import type { Transport } from "#src/state/host.js";
import { createStdioTransport, reserveStdout } from "#src/state/host.js";
import { MessageChannel } from "node:worker_threads";

/** The window thread's end of the link to the app's host, and what ends the host's side. */
interface HostLink {
  /** The channel whose `port2` goes to the window's thread. */
  readonly link: MessageChannel;

  /**
   * Stops listening to the host: a stdin that is still read keeps the process
   * alive after the window is gone, and the host then takes it for open.
   */
  stop(): void;
}

/**
 * Joins the host's transport and a `MessageChannel`: what the host sends
 * reaches the window, what the window sends reaches the host.
 *
 * @param host - `"stdio"` for JSON lines on this process's pipes, or a transport of the app's own.
 */
export function linkToHost(host: "stdio" | Transport) {
  const isStdio = host === "stdio";
  if (isStdio) {
    reserveStdout();
  }

  const transport = isStdio ? createStdioTransport() : host;
  const link = new MessageChannel();
  const stopListening = transport.listen({
    message: frame => link.port1.postMessage(frame),
    malformed: reason => process.stderr.write(
      `host: malformed message: ${reason}
`
    ),
    closed: () => link.port1.close()
  });
  link.port1.on("message", frame => transport.send(frame));
  const hostLink: HostLink = {
    link,
    stop() {
      stopListening();
      link.port1.close();
    }
  };
  return hostLink;
}
