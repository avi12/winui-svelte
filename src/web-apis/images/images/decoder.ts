import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import type { ImageCodec } from "#src/web-apis/images/image-types.js";
import { ImageBitmap, OPEN_FAILED } from "#src/web-apis/images/images/bitmap.js";
import { activeCodec } from "#src/web-apis/images/images/codec.js";

/** One sequence of frames in an image file; a Windows image file has exactly one. */
export class ImageTrack {
  readonly animated: boolean;
  readonly frameCount: number;

  /** `Infinity` for an animation: Windows does not say how often a GIF loops. */
  readonly repetitionCount: number;
  selected = true;

  constructor(frameCount: number) {
    this.frameCount = frameCount;
    this.animated = frameCount > 1;
    this.repetitionCount = this.animated ? Infinity : 0;
  }
}

/** The tracks of an `ImageDecoder`: one, once the file is read. */
export class ImageTrackList {
  readonly ready: Promise<void>;
  private readonly list: ImageTrack[] = [];

  constructor(ready: Promise<number>) {
    this.ready = ready.then(frameCount => {
      this.list.push(new ImageTrack(frameCount));
    });
  }

  get length() {
    return this.list.length;
  }

  get selectedIndex() {
    return this.list.length - 1;
  }

  get selectedTrack() {
    return this.list[0] ?? null;
  }

  item(index: number) {
    return this.list[index];
  }
}

/** What `new ImageDecoder` takes. */
export interface ImageDecoderInit {
  /** The bytes of the file, or a stream of them. */
  readonly data: BufferSource | ReadableStream<Uint8Array>;

  /** The media type of the file. */
  readonly type: string;

  /** Accepted, no effect. */
  readonly colorSpaceConversion?: "none" | "default";

  /** Whether the file's own rotation (Exif orientation) is ignored; extra, false by default. */
  readonly isOrientationIgnored?: boolean;
}

/** What `ImageDecoder.decode` takes. */
export interface ImageDecodeOptions {
  readonly frameIndex?: number;

  /** Accepted: every frame is decoded whole. */
  readonly completeFramesOnly?: boolean;
}

/** What `ImageDecoder.decode` resolves with. */
export interface ImageDecodeResult {
  /** The frame, as an `ImageBitmap` (the web has a `VideoFrame`, which a window thread does not). */
  readonly image: ImageBitmap;
  readonly complete: boolean;
}

async function bytesOfData(data: ImageDecoderInit["data"]) {
  const isStream = data instanceof ReadableStream;
  if (!isStream) {
    return new Uint8Array(ArrayBuffer.isView(data)
      ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
      : data.slice(0));
  }

  const chunks: Uint8Array[] = [];
  for await (const chunk of data) {
    chunks.push(chunk);
  }

  return new Uint8Array(Buffer.concat(chunks));
}

/**
 * The web `ImageDecoder`: decodes the frames of an image file, so an animated
 * GIF can be drawn frame by frame. Windows hands back each GIF frame as the
 * file stores it, which for an optimized GIF is the changed area only.
 */
export class ImageDecoder {
  readonly type: string;
  readonly tracks: ImageTrackList;
  readonly completed: Promise<void>;
  private isComplete = false;
  private isClosed = false;
  private readonly session: ReturnType<ImageCodec["open"]>;
  private readonly isOrientationApplied: boolean;

  /**
   * Starts reading the data.
   *
   * @throws {DOMException} `NotSupportedError` when Windows has no codec for `type`.
   */
  constructor(init: ImageDecoderInit) {
    const codec = activeCodec();
    const isSupported = codec.canDecode(init.type);
    if (!isSupported) {
      throw domException({
        name: DomErrorName.NOT_SUPPORTED,
        message: `No codec reads ${init.type}`
      });
    }

    this.type = init.type;
    this.isOrientationApplied = init.isOrientationIgnored !== true;
    this.session = bytesOfData(init.data).then(bytes => codec.open(bytes));
    this.tracks = new ImageTrackList(this.session.then(session => session.frameCount));
    this.completed = this.session.then(() => {
      this.isComplete = true;
    });
  }

  /** Whether all the data has arrived and been read. */
  get complete() {
    return this.isComplete;
  }

  /**
   * Decodes a frame.
   *
   * @param options - The `frameIndex` (0 by default).
   * @returns The frame.
   * @throws {RangeError} when the file has no such frame.
   * @throws {DOMException} `InvalidStateError` once closed or when the file cannot be read.
   */
  async decode(options: ImageDecodeOptions = {}) {
    if (this.isClosed) {
      throw domException({
        name: DomErrorName.INVALID_STATE,
        message: "The ImageDecoder is closed"
      });
    }

    const frameIndex = options.frameIndex ?? 0;
    const session = await this.session.catch((error: unknown) => {
      throw domException({
        name: DomErrorName.INVALID_STATE,
        message: `${OPEN_FAILED}: ${error instanceof Error ? error.message : String(error)}`
      });
    });
    const isInRange = Number.isInteger(frameIndex) && frameIndex >= 0 && frameIndex < session.frameCount;
    if (!isInRange) {
      throw new RangeError(`The image has ${session.frameCount} frames; there is no frame ${frameIndex}`);
    }

    const pixels = await session.decodeFrame({
      frameIndex,
      isOrientationApplied: this.isOrientationApplied
    });
    return {
      image: new ImageBitmap(pixels),
      complete: true
    };
  }

  /** Does nothing: every frame is decoded whole and on request. */
  reset() {}

  /** Stops the decoder; `decode` then rejects. */
  close() {
    this.isClosed = true;
  }

  /**
   * Whether Windows can decode a media type.
   *
   * @param type - A media type such as `image/gif`.
   * @returns True for a type a codec reads.
   */
  static async isTypeSupported(type: string) {
    return activeCodec().canDecode(type);
  }

  get [Symbol.toStringTag]() {
    return "ImageDecoder";
  }
}
