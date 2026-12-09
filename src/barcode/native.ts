// The one boundary to the native barcode engine (barcode-native, rxing behind Node-API).
import { Symbology } from "./barcode-types.ts";
import { BYTES_PER_PIXEL, clippedBoxOf } from "#src/web-apis/shape-detection/text/text-geometry.js";
import native from "#barcode-native";
import { z } from "zod";

const edgeSchema = z.number().int().positive().max(native.MAX_EDGE);

const optionsSchema = z.strictObject({
  pixels: z.custom<Uint8Array | Uint8ClampedArray>(value => value instanceof Uint8Array || value instanceof Uint8ClampedArray),
  width: edgeSchema,
  height: edgeSchema,
  // A DOMRect is a region too, so extra members are let through
  region: z.object({
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number()
  }).optional(),
  formats: z.array(z.enum(Symbology)).min(1).readonly().default(Object.values(Symbology))
}).refine(({ pixels, width, height }) => pixels.length === width * height * BYTES_PER_PIXEL, {
  error: "pixels must hold width * height RGBA values",
  path: ["pixels"]
});

/** What `detectCodes` takes: RGBA pixels row by row, their size, and optionally a region and formats. */
export type DetectCodesOptions = z.input<typeof optionsSchema>;

function parseOptions(options: DetectCodesOptions) {
  const parsed = optionsSchema.safeParse(options);
  if (!parsed.success) {
    throw new TypeError(`detectCodes: ${z.prettifyError(parsed.error)}`);
  }

  return parsed.data;
}

/**
 * Finds and decodes QR codes (model 2, every version, any rotation, mirrored
 * or inverted, with Reed-Solomon error correction), EAN-13, EAN-8, UPC-A and
 * Code 128 in RGBA pixels, on a worker thread.
 * Linear codes are read when horizontal or vertical, in either direction.
 * An image with nothing readable, or a region outside it, gives `[]`.
 *
 * @param options - The pixels, their size, and optionally a region and the formats to look for.
 * @returns Each code with its format, text, bounds and corners in the source image's pixels.
 * @throws {TypeError} For a size out of range, pixels that do not match it, or an unknown format.
 */
export async function detectCodes(options: DetectCodesOptions) {
  const { pixels, width, height, region, formats } = parseOptions(options);
  const area = clippedBoxOf({
    width,
    height,
    region
  });
  const isEmpty = area.width <= 0 || area.height <= 0;
  if (isEmpty) {
    return [];
  }

  return native.detectCodes(new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength), {
    width,
    height,
    area,
    formats: [...formats]
  });
}
