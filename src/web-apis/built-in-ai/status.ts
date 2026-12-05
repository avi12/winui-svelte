/** The answers of Chrome's built-in AI `availability()`. */
export const Availability = {
  UNAVAILABLE: "unavailable",
  DOWNLOADABLE: "downloadable",
  DOWNLOADING: "downloading",
  AVAILABLE: "available"
} as const;
/** One of `Availability`. */
export type Availability = (typeof Availability)[keyof typeof Availability];

/** Why Windows AI answers what it does; the web's `availability()` has no place for it. */
export const AiReason = {
  READY: "ready",
  MODEL_NOT_INSTALLED: "model-not-installed",
  UNSUPPORTED_HARDWARE: "unsupported-hardware",
  DISABLED_BY_USER: "disabled-by-user",
  CAPABILITY_MISSING: "capability-missing",
  OS_UPDATE_NEEDED: "os-update-needed",
  ACCESS_DENIED: "access-denied",
  NOT_PROVIDED: "not-provided"
} as const;
/** One of `AiReason`. */
export type AiReason = (typeof AiReason)[keyof typeof AiReason];
