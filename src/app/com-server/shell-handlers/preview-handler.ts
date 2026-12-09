import { serveClass } from "#src/app/com-server/link.js";
import { writeFile } from "node:fs/promises";

/** What a preview shows. */
export const PreviewKind = {
  TEXT: "text",
  IMAGE: "image"
} as const;

/** A file's preview: text, or a PNG image. */
export type PreviewContent =
  | {
    readonly kind: typeof PreviewKind.TEXT;
    readonly text: string;
  }
  | {
    readonly kind: typeof PreviewKind.IMAGE;
    readonly png: Uint8Array;
  };

/** Makes the preview of the file at `path`, or `undefined` for none. */
export type Preview = (path: string) => PreviewContent | undefined | Promise<PreviewContent | undefined>;

const VERB_PREVIEW = "preview";
/** The reply when there is nothing to show. */
export const REPLY_NONE = "none";

/**
 * The reply to each request line of a preview handler.
 *
 * @param preview - Makes a file's preview.
 * @returns An answer that writes the preview to the requested file.
 */
export function previewAnswer(preview: Preview) {
  return async ([verb, inPath, outPath]: readonly string[]) => {
    const isPreview = verb === VERB_PREVIEW && inPath !== undefined && outPath !== undefined;
    if (!isPreview) {
      throw new Error(`unknown request: ${verb}`);
    }

    const content = await preview(inPath);
    if (!content) {
      return REPLY_NONE;
    }

    const isText = content.kind === PreviewKind.TEXT;
    await writeFile(outPath, isText ? content.text : content.png);
    return content.kind;
  };
}

/**
 * Previews files in Explorer for the package's manifest; call this during
 * startup. Calling it again for the same class replaces `preview`, so a hot
 * swap needs no restart.
 *
 * @param options - The handler's `classId` and `preview`.
 * @returns A handle whose `close` stops answering.
 */
export function servePreviewHandler({ classId, preview }: {
  classId: string;
  preview: Preview;
}) {
  return serveClass({
    classId,
    answer: previewAnswer(preview)
  });
}
