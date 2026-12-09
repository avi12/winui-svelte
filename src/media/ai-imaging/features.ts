import { AiReason } from "#src/web-apis/built-in-ai/status.js";
import { reasonOfFeature } from "#src/winrt/ai-readiness.js";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { AIFeatureReadyResultState } from "#winui/microsoft/windows/ai/AIFeatureReadyResultState";
import { ImageDescriptionGenerator } from "#winui/microsoft/windows/ai/imaging/ImageDescriptionGenerator";
import { ImageObjectExtractor } from "#winui/microsoft/windows/ai/imaging/ImageObjectExtractor";
import { ImageScaler } from "#winui/microsoft/windows/ai/imaging/ImageScaler";
import { TextRecognizer } from "#winui/microsoft/windows/ai/imaging/TextRecognizer";

/** The imaging models Windows ships, each downloaded on its own. */
export const ImagingFeature = {
  UPSCALE: "upscale",
  DESCRIBE: "describe",
  RECOGNIZE_TEXT: "recognize-text",
  EXTRACT_OBJECT: "extract-object"
} as const;
/** One of `ImagingFeature`. */
export type ImagingFeature = (typeof ImagingFeature)[keyof typeof ImagingFeature];

const models = {
  [ImagingFeature.UPSCALE]: ImageScaler,
  [ImagingFeature.DESCRIBE]: ImageDescriptionGenerator,
  [ImagingFeature.RECOGNIZE_TEXT]: TextRecognizer,
  [ImagingFeature.EXTRACT_OBJECT]: ImageObjectExtractor
} as const;

/**
 * Why a feature can or cannot run on this machine now; downloads nothing.
 *
 * @param feature - Which model.
 * @returns `AiReason.READY`, or what stands in the way.
 */
export function imagingStatus(feature: ImagingFeature) {
  return reasonOfFeature(() => models[feature].getReadyState());
}

/** Throws `NotSupportedError` unless a feature can run. */
export function assertReady(feature: ImagingFeature) {
  const reason = imagingStatus(feature);
  const isReady = reason === AiReason.READY;
  if (!isReady) {
    throw domException({
      name: DomErrorName.NOT_SUPPORTED,
      message: `Windows AI imaging cannot ${feature}: ${reason}`
    });
  }
}

/**
 * Asks Windows to download a feature's model; the one call here that does.
 *
 * @param options - The `feature`, an `onProgress` and a `signal`.
 * @throws {DOMException} when Windows could not make the model ready
 */
export async function prepareImaging({ feature, onProgress, signal }: {
  feature: ImagingFeature;
  onProgress?: (progress: number) => void;
  signal?: AbortSignal;
}) {
  const pending = models[feature].ensureReadyAsync(signal);
  if (onProgress) {
    void pending.progress(onProgress);
  }

  const { status, errorDisplayText } = await pending;
  const isReady = status === AIFeatureReadyResultState.Success;
  if (!isReady) {
    throw domException({
      name: DomErrorName.NOT_SUPPORTED,
      message: `Windows could not prepare ${feature}: ${errorDisplayText}`
    });
  }
}
