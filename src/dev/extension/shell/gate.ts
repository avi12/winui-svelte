import type { ChromeSurface } from "#src/dev/extension/chrome-surface.js";
import { DevExtensionMessage } from "#src/dev/extension/protocol.js";

const OFFSCREEN_CONTEXT = "OFFSCREEN_DOCUMENT";
const POLL_MILLISECONDS = 50;
const SINGLE_DOCUMENT_ERROR = /single offscreen document/iu;

function pause() {
  return new Promise(resolve => setTimeout(resolve, POLL_MILLISECONDS));
}

/**
 * The shell's view of the runner's offscreen document: it is created once,
 * however many callers ask while the service worker starts, and a caller that
 * must talk to it waits until its modules are running (the runner posts
 * "ready", and answers a ping, so a service worker that restarted beside a
 * runner that never did still gets its handshake).
 *
 * @param options - The chrome object, the runner's page and the reasons it is created for.
 * @returns The gate.
 */
export function createRunnerGate({ chromeRoot, runnerPage, reasons }: {
  readonly chromeRoot: ChromeSurface;
  readonly runnerPage: string;
  readonly reasons: readonly string[];
}) {
  let creating: Promise<boolean> | undefined;
  let readiness: Promise<void> | undefined;
  let resolveSignal: (() => void) | undefined;
  let signal = new Promise<void>(resolve => {
    resolveSignal = resolve;
  });

  async function create() {
    const open = await chromeRoot.runtime.getContexts({ contextTypes: [OFFSCREEN_CONTEXT] });
    if (open.length > 0) {
      return false;
    }

    try {
      await chromeRoot.offscreen?.createDocument({
        url: runnerPage,
        reasons,
        justification: "runs the extension's logic so a dev run can swap it without a reload"
      });
    } catch (error) {
      // Another start of this worker created it between the check and the call
      const isDuplicate = error instanceof Error && SINGLE_DOCUMENT_ERROR.test(error.message);
      if (!isDuplicate) {
        throw error;
      }

      return false;
    }

    readiness = undefined;
    signal = new Promise<void>(resolve => {
      resolveSignal = resolve;
    });
    return true;
  }

  function ensureRunner() {
    creating ??= create().finally(() => {
      creating = undefined;
    });
    return creating;
  }

  async function handshake() {
    let isDone = false;
    async function ping() {
      while (!isDone) {
        const reply: unknown = await chromeRoot.runtime.sendMessage({ type: DevExtensionMessage.PING }).catch(() => undefined);
        if (reply === true) {
          return;
        }

        await pause();
      }
    }

    const answered = ping();
    await Promise.race([signal, answered]);
    isDone = true;
  }

  return {
    ensureRunner,
    /** Resolves once the runner's modules are running; creates the document first when there is none. */
    whenReady() {
      readiness ??= ensureRunner().then(handshake);
      return readiness;
    },
    /** The runner said it is ready. */
    markReady() {
      resolveSignal?.();
    }
  };
}
