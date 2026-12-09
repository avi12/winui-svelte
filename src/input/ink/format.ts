import { z } from "zod";

// The saved ink file: versioned JSON holding the strokes as they are drawn.

const INK_VERSION = 1;

/** The `type` of the blob that holds saved ink. */
export const INK_MIME_TYPE = "application/vnd.winui-svelte.ink+json";

/** What a stroke does: draw, or erase what is under it. */
export const InkTool = {
  PEN: "pen",
  ERASER: "eraser"
} as const;
/** One of `InkTool`'s values. */
export type InkTool = typeof InkTool[keyof typeof InkTool];

const inkSchema = z.object({
  version: z.literal(INK_VERSION),
  strokes: z.array(
             z.object({
    tool: z.enum(InkTool),
    color: z.string(),
    points: z.array(z.number())
  })
           )
});

/** One stroke: its tool, its color and `x, y, width` for every point. */
export interface InkStroke {
  readonly tool: InkTool;
  readonly color: string;
  readonly points: readonly number[];
}

/**
 * Writes strokes as a saved ink file.
 *
 * @param strokes - What was drawn.
 * @returns A blob of type `INK_MIME_TYPE`.
 */
export function serializeInk(strokes: readonly InkStroke[]) {
  return new Blob([JSON.stringify({
    version: INK_VERSION,
    strokes
  })], { type: INK_MIME_TYPE });
}

/**
 * Reads a saved ink file.
 *
 * @param blob - What `serializeInk` wrote.
 * @returns The strokes.
 * @throws {Error} When the blob is not a saved ink file.
 */
export async function parseInk(blob: Blob) {
  return inkSchema.parse(JSON.parse(await blob.text())).strokes;
}
