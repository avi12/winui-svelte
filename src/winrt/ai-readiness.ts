// What Windows AI says about a feature, shared by its text and imaging models.

import { AiReason } from "#src/web-apis/built-in-ai/status.js";
import { AIFeatureReadyState } from "#winui/microsoft/windows/ai/AIFeatureReadyState";

// E_ACCESSDENIED, as it appears in the error text of a refused WinRT call:
// what a Limited Access Feature answers without its unlock token.
const ACCESS_DENIED = /0x80070005|-2147024891|access is denied/iu;

const reasonByState = new Map<number, AiReason>([
  [AIFeatureReadyState.Ready, AiReason.READY],
  [AIFeatureReadyState.NotReady, AiReason.MODEL_NOT_INSTALLED],
  [AIFeatureReadyState.NotSupportedOnCurrentSystem, AiReason.UNSUPPORTED_HARDWARE],
  [AIFeatureReadyState.NotCompatibleWithSystemHardware, AiReason.UNSUPPORTED_HARDWARE],
  [AIFeatureReadyState.DisabledByUser, AiReason.DISABLED_BY_USER],
  [AIFeatureReadyState.CapabilityMissing, AiReason.CAPABILITY_MISSING],
  [AIFeatureReadyState.OSUpdateNeeded, AiReason.OS_UPDATE_NEEDED]
]);

/** Whether a refused call was refused for access. */
export function isAccessDenied(error: unknown) {
  return ACCESS_DENIED.test(String(error));
}

/** Reads a feature's ready state; a machine without the class answers too. */
export function reasonOfFeature(readyState: () => number) {
  try {
    return reasonByState.get(readyState()) ?? AiReason.NOT_PROVIDED;
  } catch (error) {
    return isAccessDenied(error) ? AiReason.ACCESS_DENIED : AiReason.NOT_PROVIDED;
  }
}
