import { bitmapOf, imageDataOf } from "./bitmaps.ts";
import { assertReady, ImagingFeature } from "./features.ts";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import type { ImageData } from "#src/win2d/context-2d/content/image-data.js";
import { ImageBuffer } from "#winui/microsoft/graphics/imaging/ImageBuffer";
import { ContentFilterOptions } from "#winui/microsoft/windows/ai/content-safety/ContentFilterOptions";
import { ImageDescriptionGenerator } from "#winui/microsoft/windows/ai/imaging/ImageDescriptionGenerator";
import { ImageDescriptionKind } from "#winui/microsoft/windows/ai/imaging/ImageDescriptionKind";
import { ImageDescriptionResultStatus } from "#winui/microsoft/windows/ai/imaging/ImageDescriptionResultStatus";
import { ImageObjectExtractor } from "#winui/microsoft/windows/ai/imaging/ImageObjectExtractor";
import { ImageObjectExtractorHint } from "#winui/microsoft/windows/ai/imaging/ImageObjectExtractorHint";
import { ImageScaler } from "#winui/microsoft/windows/ai/imaging/ImageScaler";
import { TextRecognizer } from "#winui/microsoft/windows/ai/imaging/TextRecognizer";

/** How `describeImage` words what it sees. */
export const DescriptionStyle = {
  BRIEF: "brief",
  DETAILED: "detailed",
  DIAGRAM: "diagram",
  ACCESSIBLE: "accessible"
} as const;
/** One of `DescriptionStyle`. */
export type DescriptionStyle = (typeof DescriptionStyle)[keyof typeof DescriptionStyle];

const kinds = {
  [DescriptionStyle.BRIEF]: ImageDescriptionKind.BriefDescription,
  [DescriptionStyle.DETAILED]: ImageDescriptionKind.DetailedDescription,
  [DescriptionStyle.DIAGRAM]: ImageDescriptionKind.DiagramDescription,
  [DescriptionStyle.ACCESSIBLE]: ImageDescriptionKind.AccessibleDescription
} as const;

/**
 * Enlarges an image with detail a plain resize would not have.
 *
 * @param options - The `image`, the size wanted and a `signal`.
 * @returns The scaled image.
 */
export async function upscaleImage({ image, width, height, signal }: {
  image: ImageData;
  width: number;
  height: number;
  signal?: AbortSignal;
}) {
  assertReady(ImagingFeature.UPSCALE);
  const scaler = await ImageScaler.createAsync(signal);
  try {
    return imageDataOf(scaler.scaleSoftwareBitmap(bitmapOf(image), width, height));
  } finally {
    scaler.close();
  }
}

/**
 * Describes an image in words, under Windows' default content filter.
 *
 * @param options - The `image`, a `style` and a `signal`.
 * @returns The description.
 * @throws {DOMException} when the filter or a policy refused it
 */
export async function describeImage({ image, style = DescriptionStyle.BRIEF, signal }: {
  image: ImageData;
  style?: DescriptionStyle;
  signal?: AbortSignal;
}) {
  assertReady(ImagingFeature.DESCRIBE);
  const generator = await ImageDescriptionGenerator.createAsync(signal);
  try {
    const buffer = ImageBuffer.createForSoftwareBitmap(bitmapOf(image));
    const { status, description } = await generator.describeAsync(buffer, kinds[style], new ContentFilterOptions(), signal);
    const isComplete = status === ImageDescriptionResultStatus.Complete;
    if (!isComplete) {
      throw domException({
        name: DomErrorName.NOT_ALLOWED,
        message: `Windows AI gave no description (status ${status})`
      });
    }

    return description;
  } finally {
    generator.close();
  }
}

/**
 * Reads the text in an image with the on-device model (NPU hardware); for the
 * OCR every machine has, see the `TextDetector` web API.
 *
 * @param options - The `image` and a `signal`.
 * @returns The lines, each with its words and their corner points.
 */
export async function recognizeImageText({ image, signal }: {
  image: ImageData;
  signal?: AbortSignal;
}) {
  assertReady(ImagingFeature.RECOGNIZE_TEXT);
  const recognizer = await TextRecognizer.createAsync(signal);
  try {
    const buffer = ImageBuffer.createForSoftwareBitmap(bitmapOf(image));
    const { lines } = await recognizer.recognizeTextFromImageAsync(buffer, signal);
    return lines.map(line => ({
      text: line.text,
      boundingBox: line.boundingBox,
      words: line.words.map(word => ({
        text: word.text,
        boundingBox: word.boundingBox,
        confidence: word.matchConfidence
      }))
    }));
  } finally {
    recognizer.close();
  }
}

/** A point of an image, in its pixels. */
export interface ImagingPoint {
  x: number;
  y: number;
}

/** A rectangle of an image, in its pixels. */
export interface ImagingRect extends ImagingPoint {
  width: number;
  height: number;
}

/**
 * Finds the object the hints point at.
 *
 * @param options - The `image`; the `rects` or `points` on the object, the
 *   `excludedPoints` off it, and a `signal`.
 * @returns A grayscale mask of the image's size marking the object.
 */
export async function extractImageObject({ image, rects = [], points = [], excludedPoints = [], signal }: {
  image: ImageData;
  rects?: ImagingRect[];
  points?: ImagingPoint[];
  excludedPoints?: ImagingPoint[];
  signal?: AbortSignal;
}) {
  assertReady(ImagingFeature.EXTRACT_OBJECT);
  const extractor = await ImageObjectExtractor.createWithSoftwareBitmapAsync(bitmapOf(image), signal);
  try {
    const hint = new ImageObjectExtractorHint(rects, points, excludedPoints);
    return imageDataOf(extractor.getSoftwareBitmapObjectMask(hint));
  } finally {
    extractor.close();
  }
}
