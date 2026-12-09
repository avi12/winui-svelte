import { CameraMessage, cameraWorkerDataSchema, openRequestOf } from "./camera-worker-protocol.ts";
import type { CameraProtocol } from "./camera-worker-protocol.ts";
import { openCaptureHere } from "./open-capture.ts";
import type { CaptureFrame } from "#src/capture/frame.js";
import { defineMessaging } from "#src/messaging/messaging.js";
import { createMessagePortTransport } from "#src/state/transports/message-port.js";
import type { OpenedCapture } from "#src/web-apis/capture/media-devices.js";
import { roInitialize } from "@microsoft/dynwinrt";
import { workerData } from "node:worker_threads";

// RO_INIT_MULTITHREADED: the apartment `MediaCapture` opens in
const MULTITHREADED_APARTMENT = 1;

// Copies a frame into the shared buffer, growing it when the frame is larger
function share({ frame, pixels }: {
  frame: CaptureFrame;
  pixels: SharedArrayBuffer;
}) {
  const length = frame.pixels.byteLength;
  const isTooSmall = pixels.byteLength < length;
  if (isTooSmall) {
    pixels.grow(length);
  }

  new Uint8Array(pixels, 0, length).set(frame.pixels);
  return {
    width: frame.width,
    height: frame.height
  };
}

/**
 * The camera worker's whole job: enters the multithreaded apartment, where
 * `MediaCapture` opens, and answers the camera link (`CameraProtocol`) until
 * a close ends the thread. An app that bundles its code starts a worker whose
 * entry calls this, and hands `installMediaDevices` the way to spawn it.
 */
export function runCameraWorker() {
  const { port, pixels } = cameraWorkerDataSchema.parse(workerData);
  roInitialize(MULTITHREADED_APARTMENT);
  const link = defineMessaging<CameraProtocol>({ transport: createMessagePortTransport({ port }) });
  let capture: OpenedCapture | undefined = undefined;

  function opened() {
    if (capture === undefined) {
      throw new Error("The camera is not open");
    }

    return capture;
  }

  link.onMessage(CameraMessage.OPEN, async ({ data: request }) => {
    capture = await openCaptureHere(openRequestOf(request));
    capture.onFailed(() => {
      link.notify(CameraMessage.FAILED);
    });
  });
  link.onMessage(CameraMessage.READ_FRAME, async () => {
    const frame = await opened().frames?.readFrame();
    return frame === undefined ? null : share({
      frame,
      pixels
    });
  });
  link.onMessage(CameraMessage.SET_VIDEO_MODE, async ({ data: mode }) => {
    await opened().setVideoMode(mode);
  });
  link.onMessage(CameraMessage.SET_AUDIO_MUTED, ({ data: isMuted }) => {
    opened().setAudioMuted(isMuted);
  });
  link.onMessage(CameraMessage.CLOSE, () => {
    capture?.close();
    capture = undefined;
    // After this answer is sent: closing the port ends the thread
    setImmediate(() => {
      link.close();
      port.close();
    });
  });
}
