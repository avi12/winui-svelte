import type { ClientHandoff, FromGeneration, GenerationData, ToGeneration } from "./protocol.ts";
import { GenerationEvent, KernelCommand } from "./protocol.ts";
import type { MessagePort } from "node:worker_threads";
import { MessageChannel, Worker } from "node:worker_threads";

/**
 * Starts one server generation: the dev server of a run, in a worker thread
 * of its own so that its module cache is empty and the package's own code
 * loads anew, or, when the app opts out, on the kernel's thread. The kernel
 * tells it what to serve and hears when it is ready.
 */
const READY_LIMIT_MILLISECONDS = 60_000;
const EXIT_LIMIT_MILLISECONDS = 10_000;

// Runs in the new thread: loads the generation by its url and starts it. A start that throws is the generation's failure
const BOOTSTRAP = `const { workerData, parentPort } = require("node:worker_threads");
import(workerData.moduleUrl).then(module => module.run(workerData.data)).catch(error => {
  parentPort.postMessage({ kind: "failed", reason: error instanceof Error ? error.stack ?? error.message : String(error) });
});`;

/** What `startServerGeneration` takes. */
export interface GenerationOptions {
  /** What the generation starts with; the line to the kernel is added by the launcher. */
  readonly data: Omit<GenerationData, "line">;
  /** The url of the module that exports `run` (`winui-svelte/dev/server-generation`, as the app resolves it). */
  readonly moduleUrl: string;
  /** Whether the generation runs on this thread (an opt-out of the worker). */
  readonly isInThread: boolean;
  /** Whether the generation's stdout goes to stderr: a host that speaks its protocol on stdout. */
  readonly isStdoutReserved: boolean;
  /** Takes what the generation says. */
  readonly onMessage: (message: FromGeneration) => void;
}

/** One running generation. */
export interface Generation {
  /** Resolves once the generation serves; rejects with why it did not start. */
  readonly ready: Promise<void>;
  /** Resolves with its exit code when its thread has ended, whoever ended it. */
  readonly exited: Promise<number>;
  /** Hands the generation a runner's line to serve. */
  attach(client: ClientHandoff): void;
  /** Tells it every runner is attached. */
  attached(count: number): void;
  /** What it hands over to the next generation. */
  snapshot(): Promise<unknown>;
  /** Answers a question it asked of the kernel. */
  answerNative(options: { readonly question: number; readonly isNative: boolean }): void;
  /** Has it close its server and end, and ends it by force after a limit; resolves with its exit code once it is gone. */
  stop(): Promise<number>;
}

interface Line {
  post(message: ToGeneration, transfer?: readonly MessagePort[]): void;
  listen(handler: (message: FromGeneration) => void): void;
  /** Resolves when the generation's thread has ended. */
  readonly exited: Promise<number>;
  end(): void;
}

function workerLine(options: GenerationOptions) {
  const worker = new Worker(BOOTSTRAP, {
    eval: true,
    workerData: {
      moduleUrl: options.moduleUrl,
      data: options.data
    },
    stdout: options.isStdoutReserved
  });
  if (options.isStdoutReserved) {
    worker.stdout.pipe(process.stderr);
  }

  const exited = new Promise<number>(resolve => {
    worker.once("exit", resolve);
  });
  worker.on("error", (error: Error) => {
    process.stderr.write(`[winui] the dev server's thread failed: ${error.stack ?? String(error)}\n`);
  });
  const line: Line = {
    post: (message, transfer) => worker.postMessage(message, transfer === undefined ? undefined : [...transfer]),
    listen: handler => worker.on("message", handler),
    exited,
    end() {
      worker.terminate().catch(() => undefined);
    }
  };
  return line;
}

async function threadLine(options: GenerationOptions) {
  const channel = new MessageChannel();
  const { run } = await import(/* @vite-ignore */ options.moduleUrl);
  const exited = Promise.withResolvers<number>();
  channel.port1.on("close", () => exited.resolve(0));
  void run({
    ...options.data,
    line: channel.port2
  }).catch((error: unknown) => {
    channel.port1.emit("message", {
      kind: GenerationEvent.FAILED,
      reason: error instanceof Error ? error.stack ?? error.message : String(error)
    });
  });
  const line: Line = {
    post: (message, transfer) => channel.port1.postMessage(message, transfer === undefined ? undefined : [...transfer]),
    listen: handler => channel.port1.on("message", handler),
    exited: exited.promise,
    end: () => channel.port1.close()
  };
  return line;
}

/**
 * Starts a generation.
 *
 * @param options - What it serves, where its code is, and where it runs.
 * @returns The running generation, not yet ready (`ready`).
 */
export async function startServerGeneration(options: GenerationOptions) {
  const line = options.isInThread ? await threadLine(options) : workerLine(options);
  const readiness = Promise.withResolvers<void>();
  const snapshots: ((data: unknown) => void)[] = [];
  const timer = setTimeout(
    () => readiness.reject(new Error(`the dev server did not become ready in ${READY_LIMIT_MILLISECONDS / 1000} seconds`)),
    READY_LIMIT_MILLISECONDS
  );
  line.listen(message => {
    if (message.kind === GenerationEvent.READY) {
      clearTimeout(timer);
      readiness.resolve();
      return;
    }

    if (message.kind === GenerationEvent.FAILED) {
      clearTimeout(timer);
      readiness.reject(new Error(message.reason));
      return;
    }

    if (message.kind === GenerationEvent.SNAPSHOT) {
      snapshots.shift()?.(message.data);
      return;
    }

    options.onMessage(message);
  });
  void line.exited.then(() => {
    clearTimeout(timer);
    readiness.reject(new Error("the dev server's thread ended before it was ready"));
  });
  // A failed start is told to the caller, who awaits `ready`; this one is not awaited again
  readiness.promise.catch(() => undefined);
  const generation: Generation = {
    ready: readiness.promise,
    exited: line.exited,
    attach(client) {
      line.post({
        kind: KernelCommand.ATTACH_CLIENT,
        ...client
      }, [client.port]);
    },
    attached(count) {
      line.post({
        kind: KernelCommand.ATTACHED,
        count
      });
    },
    snapshot() {
      const answered = new Promise<unknown>(resolve => {
        snapshots.push(resolve);
      });
      line.post({ kind: KernelCommand.SNAPSHOT_REQUEST });
      return answered;
    },
    answerNative({ question, isNative }) {
      line.post({
        kind: KernelCommand.IS_NATIVE_ANSWER,
        question,
        isNative
      });
    },
    async stop() {
      line.post({ kind: KernelCommand.STOP });
      const timeout = setTimeout(line.end, EXIT_LIMIT_MILLISECONDS);
      const code = await line.exited;
      clearTimeout(timeout);
      return code;
    }
  };
  return generation;
}
