import type { AiBackend, AiModel } from "./backend.ts";
import { AiReason, Availability } from "./status.ts";
import { windowsAiBackend } from "./windows-backend.ts";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";

/** The Windows extra every built-in AI call takes: what to run on. */
export interface AiOptions {
  readonly backend?: AiBackend;
}

const availabilityByReason = {
  [AiReason.READY]: Availability.AVAILABLE,
  [AiReason.MODEL_NOT_INSTALLED]: Availability.DOWNLOADABLE,
  [AiReason.UNSUPPORTED_HARDWARE]: Availability.UNAVAILABLE,
  [AiReason.DISABLED_BY_USER]: Availability.UNAVAILABLE,
  [AiReason.CAPABILITY_MISSING]: Availability.UNAVAILABLE,
  [AiReason.OS_UPDATE_NEEDED]: Availability.UNAVAILABLE,
  [AiReason.ACCESS_DENIED]: Availability.UNAVAILABLE,
  [AiReason.NOT_PROVIDED]: Availability.UNAVAILABLE
} as const satisfies Record<AiReason, Availability>;

/**
 * Whether Windows AI's language model can be used here, and why not.
 *
 * @param options - What to ask; Windows when omitted.
 * @returns Chrome's availability and the Windows reason. Nothing is downloaded.
 */
export function windowsAiStatus({ backend = windowsAiBackend() }: AiOptions = {}) {
  const reason = backend.reason();
  return {
    availability: availabilityByReason[reason],
    reason
  };
}

/**
 * Loads the model when it is ready. Chrome's `create()` would download a
 * missing model; this never does.
 *
 * @param options - What to run on.
 * @returns The model.
 */
export async function loadModel({ backend = windowsAiBackend() }: AiOptions) {
  const { availability, reason } = windowsAiStatus({ backend });
  const isReady = availability === Availability.AVAILABLE;
  if (!isReady) {
    const isRefused = reason === AiReason.ACCESS_DENIED || reason === AiReason.CAPABILITY_MISSING;
    throw domException({
      name: isRefused ? DomErrorName.NOT_ALLOWED : DomErrorName.NOT_SUPPORTED,
      message: `Windows AI cannot be used: ${reason}`
    });
  }

  return backend.createModel();
}

/** A session over one loaded model, until `destroy()`. */
export abstract class AiSession {
  private isDestroyed = false;

  private readonly model: AiModel;

  protected constructor(model: AiModel) {
    this.model = model;
  }

  /** Releases the model; every later call rejects. */
  destroy() {
    if (this.isDestroyed) {
      return;
    }

    this.isDestroyed = true;
    this.model.close();
  }

  protected openModel() {
    if (this.isDestroyed) {
      throw domException({
        name: DomErrorName.INVALID_STATE,
        message: "The session is destroyed"
      });
    }

    return this.model;
  }
}
