import type { CaptureFrame } from "#src/capture/frame.js";
import { BitmapAlphaMode } from "#winui/windows/graphics/imaging/BitmapAlphaMode";
import { BitmapPixelFormat } from "#winui/windows/graphics/imaging/BitmapPixelFormat";
import { SoftwareBitmap } from "#winui/windows/graphics/imaging/SoftwareBitmap";
import type { MediaFrameReader } from "#winui/windows/media/capture/frames/MediaFrameReader";
import { MediaFrameReaderStartStatus } from "#winui/windows/media/capture/frames/MediaFrameReaderStartStatus";
import { MediaFrameSourceGroup } from "#winui/windows/media/capture/frames/MediaFrameSourceGroup";
import { MediaFrameSourceKind } from "#winui/windows/media/capture/frames/MediaFrameSourceKind";
import type { MediaCapture } from "#winui/windows/media/capture/MediaCapture";
import { MediaStreamType } from "#winui/windows/media/capture/MediaStreamType";
import { CryptographicBuffer } from "#winui/windows/security/cryptography/CryptographicBuffer";
import { Buffer as WinRtBuffer } from "#winui/windows/storage/streams/Buffer";

// MediaEncodingSubtypes.Bgra8; the reader hands frames over in it, and they
// are turned into RGBA for `ImageData`
const BGRA8_SUBTYPE = "BGRA8";
const BYTES_PER_PIXEL = 4;

// The stream a camera's color picture comes on, in the order it is taken:
// some webcams have no separate record or photo stream, only a preview
const STREAM_PREFERENCE = [MediaStreamType.VideoRecord, MediaStreamType.VideoPreview] as const;

/** The frames of an opened camera, newest first; `undefined` until Windows delivers one. */
export interface CameraFrames {
  readFrame(): Promise<CaptureFrame | undefined>;
}

// The capture's map of sources cannot be walked, so the camera's color
// streams are found through its source group and looked up by id
async function colorSourceOf({ capture, deviceId }: {
  capture: MediaCapture;
  deviceId: string;
}) {
  const groups = [...((await MediaFrameSourceGroup.findAllAsync()) ?? [])];
  const colors = groups
    .flatMap(group => [...(group.sourceInfos ?? [])])
    .filter(info => info.deviceInformation?.id === deviceId && info.sourceKind === MediaFrameSourceKind.Color);
  const preferred = STREAM_PREFERENCE.map(streamType => colors.find(info => info.mediaStreamType === streamType));
  const info = preferred.find(match => match !== undefined) ?? colors[0];
  return info === undefined ? undefined : capture.frameSources?.get(info.id);
}

async function startReader({ capture, deviceId }: {
  capture: MediaCapture;
  deviceId: string;
}) {
  const source = await colorSourceOf({
    capture,
    deviceId
  });
  if (source === undefined) {
    throw new Error("The camera has no color stream");
  }

  const reader = await capture.createFrameReaderAsync(source, BGRA8_SUBTYPE);
  const status = await reader.startAsync();
  const isStarted = status === MediaFrameReaderStartStatus.Success;
  if (!isStarted) {
    reader.close();
    throw new Error(`The camera's frame reader did not start: ${status}`);
  }

  return reader;
}

function pixelsOf(bitmap: SoftwareBitmap) {
  const rgba = SoftwareBitmap.convert(bitmap, BitmapPixelFormat.Rgba8, BitmapAlphaMode.Straight);
  try {
    const { pixelWidth: width, pixelHeight: height } = rgba;
    const buffer = new WinRtBuffer(width * height * BYTES_PER_PIXEL);
    rgba.copyToBuffer(buffer);
    // A copy that owns its memory, so a worker can transfer it
    const pixels = new Uint8Array(CryptographicBuffer.copyToByteArray(buffer));
    return {
      width,
      height,
      pixels
    } satisfies CaptureFrame;
  } finally {
    rgba.close();
  }
}

function latestOf(reader: MediaFrameReader) {
  const reference = reader.tryAcquireLatestFrame();
  try {
    const bitmap = reference?.videoMediaFrame?.softwareBitmap;
    return bitmap == null ? undefined : pixelsOf(bitmap);
  } finally {
    reference?.close();
  }
}

/**
 * The newest picture of an opened camera, as RGBA. The reader starts at the
 * first read, so a stream nobody grabs from costs nothing; the capture must
 * keep its frames in memory the CPU reads (`MediaCaptureMemoryPreference.Cpu`).
 *
 * @param options - `capture`: an initialised capture; `deviceId`: the camera it opened.
 * @returns The frames, and the way to stop reading them.
 */
export function openCameraFrames({ capture, deviceId }: {
  readonly capture: MediaCapture;
  readonly deviceId: string;
}) {
  let reader: Promise<MediaFrameReader> | undefined;

  const frames = {
    async readFrame() {
      reader ??= startReader({
        capture,
        deviceId
      });
      return latestOf(await reader);
    },
    async close() {
      const started = reader;
      reader = undefined;
      const open = await started?.catch(() => undefined);
      await open?.stopAsync();
      open?.close();
    }
  } satisfies CameraFrames & { close(): Promise<void> };
  return frames;
}
