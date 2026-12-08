import type { ProtocolWithReturn } from "#src/messaging/protocol-map.js";
import type { VideoMode } from "#src/web-apis/capture/media-constraints.js";
import type { OpenRequest } from "#src/web-apis/capture/media-devices.js";
import { MessagePort } from "node:worker_threads";
import { z } from "zod";

// The link between `getUserMedia` and the thread that holds its `MediaCapture`
// when `captureThread` is "worker": a ProtocolMap over a MessagePort, one
// worker per capture. Messages are JSON, so a frame's pixels do not ride in
// them: the worker writes them into the shared buffer it was started with, and
// `readFrame` answers only their size.

/** The messages of the camera link, by their names on the wire. */
export const CameraMessage = {
  OPEN: "open",
  READ_FRAME: "readFrame",
  SET_VIDEO_MODE: "setVideoMode",
  SET_AUDIO_MUTED: "setAudioMuted",
  CLOSE: "close",
  // Worker to caller: the device failed (unplugged, or taken by another app)
  FAILED: "failed"
} as const;

const videoModeSchema = z.object({
  width: z.number(),
  height: z.number(),
  frameRate: z.number()
}) satisfies z.ZodType<VideoMode>;

/** `VideoMode` as JSON. */
type WireVideoMode = z.infer<typeof videoModeSchema>;

// `OpenRequest` as JSON: an absent member is null, since JSON has no `undefined`
const wireOpenRequestSchema = z.object({
  audioDeviceId: z.string().nullable(),
  videoDeviceId: z.string().nullable(),
  videoMode: videoModeSchema.nullable(),
  sharingMode: z.enum(["shared", "exclusive"]),
  profileId: z.string().nullable()
});

/** `OpenRequest` as JSON. */
export type WireOpenRequest = z.infer<typeof wireOpenRequestSchema>;

const frameSizeSchema = z.object({
  width: z.int(),
  height: z.int()
});

/** Where a frame was written in the shared buffer: its first `width * height * 4` bytes, RGBA. */
export type FrameSize = z.infer<typeof frameSizeSchema>;

/** The camera link's ProtocolMap. */
export interface CameraProtocol {
  [CameraMessage.OPEN]: ProtocolWithReturn<WireOpenRequest, void>;

  // null while Windows has delivered no frame yet
  [CameraMessage.READ_FRAME]: ProtocolWithReturn<void, FrameSize | null>;
  [CameraMessage.SET_VIDEO_MODE]: ProtocolWithReturn<WireVideoMode, void>;
  [CameraMessage.SET_AUDIO_MUTED]: ProtocolWithReturn<boolean, void>;
  [CameraMessage.CLOSE]: ProtocolWithReturn<void, void>;
  [CameraMessage.FAILED]: ProtocolWithReturn<void, void>;
}

/** What a camera worker is started with, as its `workerData`: its end of the link, and a growable pixel buffer. */
export const cameraWorkerDataSchema = z.object({
  port: z.instanceof(MessagePort),
  pixels: z.instanceof(SharedArrayBuffer)
});

/** What a camera worker is started with. */
export type CameraWorkerData = z.infer<typeof cameraWorkerDataSchema>;

/**
 * `OpenRequest` as JSON.
 *
 * @param request - The request.
 * @returns The request with its absent members null.
 */
export function wireOpenRequestOf(request: OpenRequest) {
  return {
    audioDeviceId: request.audioDeviceId ?? null,
    videoDeviceId: request.videoDeviceId ?? null,
    videoMode: request.videoMode ?? null,
    sharingMode: request.sharingMode,
    profileId: request.profileId ?? null
  } satisfies WireOpenRequest;
}

/**
 * The request a worker received, checked, as `openCaptureHere` takes it.
 *
 * @param wire - The request off the link.
 * @returns The request, opened on the worker's own thread.
 */
export function openRequestOf(wire: WireOpenRequest) {
  const { audioDeviceId, videoDeviceId, videoMode, sharingMode, profileId } = wireOpenRequestSchema.parse(wire);
  return {
    audioDeviceId: audioDeviceId ?? undefined,
    videoDeviceId: videoDeviceId ?? undefined,
    videoMode: videoMode ?? undefined,
    sharingMode,
    profileId: profileId ?? undefined,
    captureThread: "caller"
  } satisfies OpenRequest;
}
