/** A WinRT object that holds a camera buffer until it is closed. */
interface Closable {
  close(): void;
}

/** The part of a `MediaFrameReference` a read touches. */
interface FrameReference<Bitmap extends Closable> extends Closable {
  readonly videoMediaFrame: { readonly softwareBitmap: Bitmap | null } | null;
}

/** The part of a `MediaFrameReader` a read touches. */
export interface LatestFrameReader<Bitmap extends Closable> {
  tryAcquireLatestFrame(): FrameReference<Bitmap> | null;
}

/**
 * Copies the newest frame of a reader out and frees it: the frame's bitmap
 * and its reference are both closed on every path, a copy that throws
 * included, since a reader whose small pool of frames is held stalls.
 *
 * @param options - `reader`: the started reader; `copy`: what the bitmap is turned into.
 * @returns The copy, or `undefined` when the reader has no frame yet.
 */
export function readLatestFrame<Bitmap extends Closable, Copy>({ reader, copy }: {
  readonly reader: LatestFrameReader<Bitmap>;
  readonly copy: (bitmap: Bitmap) => Copy;
}) {
  const reference = reader.tryAcquireLatestFrame();
  let bitmap: Bitmap | null | undefined;
  try {
    bitmap = reference?.videoMediaFrame?.softwareBitmap;
    return bitmap == null ? undefined : copy(bitmap);
  } finally {
    bitmap?.close();
    reference?.close();
  }
}
