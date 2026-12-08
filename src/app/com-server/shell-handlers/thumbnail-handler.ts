import { PreviewKind, REPLY_NONE } from "./preview-handler.ts";
import { serveClass } from "#src/app/com-server/link.js";
import { writeFile } from "node:fs/promises";

/** Draws a PNG at most `size` pixels on a side, or `undefined` for none. */
export type Thumbnail = (request: {
  readonly path: string;
  readonly size: number;
}) => Uint8Array | undefined | Promise<Uint8Array | undefined>;

const VERB_THUMBNAIL = "thumbnail";

/**
 * The reply to each request line of a thumbnail handler.
 *
 * @param thumbnail - Draws a file's thumbnail.
 * @returns An answer that writes the thumbnail to the requested file.
 */
export function thumbnailAnswer(thumbnail: Thumbnail) {
  return async ([verb, inPath, outPath, sizeText]: readonly string[]) => {
    const size = Number(sizeText);
    const isSize = Number.isInteger(size) && size > 0;
    const isThumbnail = verb === VERB_THUMBNAIL && inPath !== undefined && outPath !== undefined && isSize;
    if (!isThumbnail) {
      throw new Error(`unknown request: ${verb}`);
    }

    const png = await thumbnail({
      path: inPath,
      size
    });
    if (!png) {
      return REPLY_NONE;
    }

    await writeFile(outPath, png);
    return PreviewKind.IMAGE;
  };
}

/**
 * Draws Explorer's thumbnails for the package's manifest; call this during
 * startup. Calling it again for the same class replaces `thumbnail`, so a hot
 * swap needs no restart.
 *
 * @param options - The handler's `classId` and `thumbnail`.
 * @returns A handle whose `close` stops answering.
 */
export function serveThumbnailHandler({ classId, thumbnail }: {
  classId: string;
  thumbnail: Thumbnail;
}) {
  return serveClass({
    classId,
    answer: thumbnailAnswer(thumbnail)
  });
}
