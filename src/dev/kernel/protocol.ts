import { createHash } from "node:crypto";
import path from "node:path";
import type { MessagePort } from "node:worker_threads";

/**
 * The words the kernel and a server generation say to each other. The kernel
 * is the small part of a dev run that never changes while the app runs; a
 * generation is the dev server, loaded anew each time it is replaced. Both
 * lines are plain structured-clone messages, so this file holds types and
 * constants only.
 */
export const KERNEL_VERSION = 1;

/**
 * The longest a wait holds the saves behind it. Past it the wait is dropped,
 * with a line saying which, and the queue goes on: the threads' answers to a
 * change, the server's decision on it, an install's hold, and a runner's
 * request that has had no answer.
 */
export const HELD_LIMIT_MILLISECONDS = 15_000;

/** The runners a generation serves: the window's thread or a dev worker. */
export const ClientKind = {
  WINDOW: "window",
  WORKER: "worker"
} as const;
/** One of the values of `ClientKind`. */
export type ClientKind = typeof ClientKind[keyof typeof ClientKind];

/** What the kernel tells a generation. */
export const KernelCommand = {
  ATTACH_CLIENT: "attach-client",
  ATTACHED: "attached",
  SNAPSHOT_REQUEST: "snapshot-request",
  IS_NATIVE_ANSWER: "is-native-answer",
  STOP: "stop"
} as const;

/** What a generation tells the kernel. */
export const GenerationEvent = {
  READY: "ready",
  FAILED: "failed",
  REPLACE_ME: "replace-me",
  SAVED: "saved",
  CONFIG: "config",
  SNAPSHOT: "snapshot",
  IS_NATIVE: "is-native"
} as const;

/** A runner's line, handed to the generation that serves it. */
export interface AttachClient {
  readonly kind: typeof KernelCommand.ATTACH_CLIENT;
  readonly clientId: number;
  readonly environment: ClientKind;
  readonly port: MessagePort;
}

/** Every client is attached: a replacement generation may now ask its runners to revalidate. */
export interface Attached {
  readonly kind: typeof KernelCommand.ATTACHED;
  readonly count: number;
}

/** The generation is asked for what the next one needs to carry on. */
export interface SnapshotRequest {
  readonly kind: typeof KernelCommand.SNAPSHOT_REQUEST;
}

/** The answer to `IsNative`. */
export interface IsNativeAnswer {
  readonly kind: typeof KernelCommand.IS_NATIVE_ANSWER;
  readonly question: number;
  readonly isNative: boolean;
}

/** The generation is to close its server and end. */
export interface Stop {
  readonly kind: typeof KernelCommand.STOP;
}

/** What a kernel sends to a generation. */
export type ToGeneration = AttachClient | Attached | SnapshotRequest | IsNativeAnswer | Stop;

/** The generation serves; `needsKernel` is the oldest kernel it can run under. */
export interface Ready {
  readonly kind: typeof GenerationEvent.READY;
}

/** The generation could not start, and says why. */
export interface Failed {
  readonly kind: typeof GenerationEvent.FAILED;
  readonly reason: string;
}

/** The generation asks to be replaced by a new one. */
export interface ReplaceMe {
  readonly kind: typeof GenerationEvent.REPLACE_ME;
  readonly reason: string;
}

/** A file of the app was saved: what an app that waits for a save (a background that failed) starts again on. */
export interface Saved {
  readonly kind: typeof GenerationEvent.SAVED;
}

/** What the dev run publishes: the variables every thread and process of the run takes, and the dev run file an app the OS starts reads. */
export interface Config {
  readonly kind: typeof GenerationEvent.CONFIG;
  readonly variables: Readonly<Record<string, string>>;
  readonly run?: {
    readonly appId: string;
    readonly config: object;
  };
}

/** What the next generation needs, as plain data (the generation's own shape). */
export interface Snapshot {
  readonly kind: typeof GenerationEvent.SNAPSHOT;
  readonly data: unknown;
}

/** The generation asks whether Node loads a file itself (the app's own `isNative`). */
export interface IsNative {
  readonly kind: typeof GenerationEvent.IS_NATIVE;
  readonly question: number;
  readonly file: string;
}

/** What a generation sends to its kernel. */
export type FromGeneration = Ready | Failed | ReplaceMe | Saved | Config | Snapshot | IsNative;

/** What a generation starts with (the `workerData` of its thread). */
export interface GenerationData {
  readonly root: string;
  readonly configFile?: string | undefined;
  readonly kernelVersion: number;
  /** What the generation before it handed over; absent for the first. */
  readonly snapshot?: unknown;
  /** Whether the app has its own `isNative`, which only the kernel can answer. */
  readonly hasNativeQuestion: boolean;
  /** The module the window loads first, compiled at once. */
  readonly first?: string | undefined;
  /** The named pipe on which the kernel serves the threads of an app the OS starts, which the dev run file names. */
  readonly moduleServer?: string | undefined;
  /** The named pipe the processes this run starts reach the module server on. */
  readonly childModuleServer?: string | undefined;
  /** The line to the kernel, when the generation runs on the kernel's own thread. */
  readonly line?: MessagePort | undefined;
}

/** What the kernel's switchboard hands a generation for each runner. */
export interface ClientHandoff {
  readonly clientId: number;
  readonly environment: ClientKind;
  readonly port: MessagePort;
}

/** The variable through which the kernel tells the processes of a run where `winui part` reaches them. */
export const DEV_CONTROL_VARIABLE = "WINUI_DEV_CONTROL";

const CONTROL_DIGEST_LENGTH = 16;
const PIPE_FOLDER = "\\\\.\\pipe\\";

/**
 * The start of the names of the control pipes of one app folder: each process
 * of the run that has parts serves `<prefix>-<pid>-<thread>`, and `winui part`
 * finds them by listing the pipe folder.
 *
 * @param root - The app's folder.
 * @returns The pipe name prefix, with the pipe folder in front.
 */
export function controlPipePrefix(root: string) {
  const digest = createHash("sha256").update(path.resolve(root).toLowerCase()).digest("hex").slice(0, CONTROL_DIGEST_LENGTH);
  return `${PIPE_FOLDER}winui-part-${digest}`;
}

/** What `winui part` asks a process that has parts. */
export const PartControlCommand = {
  LIST: "list",
  RUN: "run"
} as const;
/** One of the values of `PartControlCommand`. */
export type PartControlCommand = typeof PartControlCommand[keyof typeof PartControlCommand];

/** How a request to run a part ended. */
export const PendingPartOutcome = {
  /** The part was pending, and ran. */
  RAN: "ran",
  /** The part was not pending (it runs, or stopped), and ran anyway. */
  RAN_NOT_PENDING: "ran-not-pending",
  /** No part has that name. */
  UNKNOWN: "unknown"
} as const;

/** One line of a control request. */
export interface PartControlRequest {
  readonly command: PartControlCommand;
  /** The part to run, for `run`. */
  readonly name?: string | undefined;
}
