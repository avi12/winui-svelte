import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import type { ImageCodec } from "#src/web-apis/images/image-types.js";

/** What `createImageBitmap` reads the bytes of: a `Blob`, a `File`, a `NativeFile`. */
export interface BlobSource {
  readonly type: string;
  arrayBuffer(): Promise<ArrayBuffer>;
}

interface Installed {
  readonly codec: ImageCodec;
}

export let installed: Installed | undefined;

/** Replaces this module's `installed`. */
export function setInstalled(value: Installed | undefined) {
  installed = value;
}

/**
 * The installed image codec; throws before the install.
 *
 */
export function activeCodec() {
  if (!installed) {
    throw domException({
      name: DomErrorName.INVALID_STATE,
      message: "The image codecs are not installed: call installImageCodecs() first"
    });
  }

  return installed.codec;
}

/**
 * Whether a value is a Blob-like image source.
 *
 */
export function isBlobSource(value: unknown): value is BlobSource {
  const isObject = typeof value === "object" && value !== null;
  return isObject && "arrayBuffer" in value && typeof value.arrayBuffer === "function";
}
