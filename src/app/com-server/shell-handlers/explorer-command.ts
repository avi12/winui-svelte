import { serveClass } from "#src/app/com-server/link.js";

/** How Explorer shows the command (`EXPCMDSTATE`). */
export const ExplorerCommandState = {
  ENABLED: 0,
  DISABLED: 1,
  HIDDEN: 2
} as const;
/** One of `ExplorerCommandState`. */
export type ExplorerCommandState = (typeof ExplorerCommandState)[keyof typeof ExplorerCommandState];

const VERB_INVOKE = "invoke";
const VERB_STATE = "state";

/** What an app does for its Explorer command. */
export interface ExplorerCommandHandlers {
  /** The `id` of the manifest's `explorer-command` extension. */
  readonly classId: string;

  /** The user chose the command; `paths` is the selection. */
  onInvoke(paths: readonly string[]): void;

  /** The title now; the manifest's title when omitted or empty, and while the app is closed. */
  title?(): string;

  /** The state now; enabled when omitted and while the app is closed. */
  state?(): ExplorerCommandState;
}

/**
 * Answers an Explorer context menu command declared in the package's manifest.
 * Explorer waits about 150 ms for `title` and `state`, so they must not do
 * work. Calling it again for the same class replaces the handlers, so a hot
 * swap needs no restart. Choosing the command while the app is closed starts it
 * with the manifest's `parameters`; call this during startup.
 *
 * @param handlers - The class and what it does.
 * @returns A handle whose `close` stops answering.
 */
export function serveExplorerCommand({ classId, onInvoke, title, state }: ExplorerCommandHandlers) {
  return serveClass({
    classId,
    answer([verb, ...fields]) {
      const isInvoke = verb === VERB_INVOKE;
      if (isInvoke) {
        // After the reply: the server must not wait for what the app does
        setImmediate(onInvoke, fields);
        return "ok";
      }

      const isState = verb === VERB_STATE;
      if (!isState) {
        throw new Error(`unknown request: ${verb}`);
      }

      const text = title?.().replaceAll(/[\t\r\n]/gu, " ") ?? "";
      return `${state?.() ?? ExplorerCommandState.ENABLED}\t${text}`;
    }
  });
}
