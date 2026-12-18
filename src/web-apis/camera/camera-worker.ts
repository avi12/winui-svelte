import { CameraMessage, wireOpenRequestOf } from "./camera-worker-protocol.ts";
import type { CameraProtocol, CameraWorkerData } from "./camera-worker-protocol.ts";
import { defineMessaging } from "#src/messaging/messaging.js";
import { createMessagePortTransport } from "#src/state/transports/message-port.js";
import type { VideoMode } from "#src/web-apis/capture/media-constraints.js";
import type { OpenedCapture, OpenRequest } from "#src/web-apis/capture/media-devices.js";
import { workerSourceOf } from "#src/runtime/worker-source.js";
import { spawnWorker } from "#src/dev/workers/spawn.js";
import { MessageChannel } from "node:worker_threads";
import type { MessagePort } from "node:worker_threads";

const BYTES_PER_PIXEL = 4;

// The largest frame the shared buffer grows to: 4K UHD. It is reserved, not
// committed, so a small camera costs only its own frames.
const MAX_FRAME_BYTES = 3840 * 2160 * BYTES_PER_PIXEL;

/** What a camera worker is started with: `new Worker(entry, start)` takes it as its options. */
export interface CameraWorkerStart {
  readonly workerData: CameraWorkerData;

  // Mutable, as `WorkerOptions` declares it, so the start is handed over as it is
  readonly transferList: MessagePort[];
}

/** Starts a camera worker: a thread whose entry calls `runCameraWorker`, given `start`. */
export type SpawnCameraWorker = (start: CameraWorkerStart) => unknown;

// The name an app gives its camera worker in `build.entries`
const CAMERA_WORKER_ENTRY = "camera-worker";

/**
 * The library's own camera worker, from the module beside this one; in a dev
 * run of an app that declares a `camera-worker` entry, that entry's source,
 * which ends and starts again on the next capture when a file it loaded
 * changes (`spawnWorker`). An app whose bundle moves that module passes its
 * own `SpawnCameraWorker`: `start => new Worker(entryUrl, start)`.
 *
 * @param start - The worker's data and the port it takes over.
 * @returns The worker.
 */
export function spawnCameraWorker(start: CameraWorkerStart) {
  const source = workerSourceOf({
    base: import.meta.url,
    module: "./camera-worker-job",
    run: "runCameraWorker"
  });
  return spawnWorker({
    ...start,
    entry: CAMERA_WORKER_ENTRY,
    source
  });
}

/**
 * Opens a capture on a worker thread of its own, in the multithreaded
 * apartment `MediaCapture` needs, so `getUserMedia` works from WinUI's UI
 * thread. The track gets the frames, the format and the microphone's mute;
 * the `MediaCapture` and the camera's axes stay on the worker, so `native`
 * and `camera` are absent.
 *
 * @param options - `request`: what to open; `spawn`: how to start the worker.
 * @returns The opened capture.
 */
export async function openCaptureOnWorker({ request, spawn }: {
  readonly request: OpenRequest;
  readonly spawn: SpawnCameraWorker;
}) {
  const { port1, port2 } = new MessageChannel();
  const pixels = new SharedArrayBuffer(0, { maxByteLength: MAX_FRAME_BYTES });
  spawn({
    workerData: {
      port: port2,
      pixels
    },
    transferList: [port2]
  });
  const link = defineMessaging<CameraProtocol>({ transport: createMessagePortTransport({ port: port1 }) });
  const failedListeners = new Set<() => void>();
  link.onMessage(CameraMessage.FAILED, () => {
    for (const listener of failedListeners) {
      listener();
    }
  });

  function close() {
    link.notify(CameraMessage.CLOSE);
    link.close();
  }

  try {
    await link.sendMessage(CameraMessage.OPEN, wireOpenRequestOf(request));
  } catch (error) {
    close();
    throw error;
  }

  // One read at a time: the shared buffer holds one frame
  let reading: Promise<unknown> = Promise.resolve();
  async function readFrame() {
    const size = await link.sendMessage(CameraMessage.READ_FRAME);
    if (size === null) {
      return undefined;
    }

    const length = size.width * size.height * BYTES_PER_PIXEL;
    return {
      width: size.width,
      height: size.height,
      pixels: new Uint8Array(pixels, 0, length).slice()
    };
  }

  const hasVideo = request.videoDeviceId !== undefined;
  const opened = {
    native: undefined,
    camera: undefined,
    frames: hasVideo ? {
      readFrame() {
        const next = reading.then(readFrame, readFrame);
        reading = next;
        return next;
      }
    } : undefined,
    async setVideoMode(mode: VideoMode) {
      await link.sendMessage(CameraMessage.SET_VIDEO_MODE, mode);
    },
    setAudioMuted(isMuted: boolean) {
      link.notify(CameraMessage.SET_AUDIO_MUTED, isMuted);
    },
    onFailed(callback: () => void) {
      failedListeners.add(callback);
      return () => {
        failedListeners.delete(callback);
      };
    },
    close
  } satisfies OpenedCapture;
  return opened;
}
