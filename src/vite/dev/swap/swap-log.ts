import { describeError } from "#src/vite/compile/diagnostics.js";
import { format } from "node:util";

/** What a runner logs: an error is described by where it is (a compile error's file and line), not dumped with everything it carries. */
export type SwapLog = ReturnType<typeof swapLog>;

/**
 * The runner's log function over `send`, which carries one formatted line to
 * the dev server (a worker's own stderr goes through its owner, which may be
 * busy or gone).
 */
export function swapLog(send: (line: string) => void) {
  return (...messages: (string | Error)[]) => {
    const lines = messages.map(message => message instanceof Error ? describeError(message) : message);
    send(format(...lines));
  };
}
