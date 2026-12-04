/**
 * Finds and decodes the codes in RGBA pixels. The pixels are reduced to
 * luminance before this returns, so the caller may reuse its buffer at once.
 *
 * Throws `InvalidArg` for a request that does not fit the pixels.
 */
export declare function detectCodes(pixels: Uint8Array, request: NativeRequest): Promise<Array<NativeCode>>

/** The longest side an image may have. */
export declare const MAX_EDGE: number

/** A whole-pixel rectangle of the image. */
export interface NativeArea {
  /** Pixels from the left. */
  x: number
  /** Pixels from the top. */
  y: number
  /** Width in pixels. */
  width: number
  /** Height in pixels. */
  height: number
}

/** One decoded code. */
export interface NativeCode {
  /** The symbology. */
  format: Symbology
  /** The decoded content. */
  text: string
  /** The upright rectangle around the code. */
  bounds: NativeArea
  /** Clockwise from the code's top-left as it reads. */
  corners: Array<NativePoint>
}

/** A position in the image, in pixels. */
export interface NativePoint {
  /** Pixels from the left. */
  x: number
  /** Pixels from the top. */
  y: number
}

/** What to search. */
export interface NativeRequest {
  /** Image width in pixels. */
  width: number
  /** Image height in pixels. */
  height: number
  /** The part to search, inside the image. */
  area: NativeArea
  /** What to look for; at least one. */
  formats: Array<Symbology>
}

/** The symbologies the engine reads. */
export declare function supportedFormats(): Array<Symbology>

/** One symbology, named as the Shape Detection API names it. */
export type Symbology = 'qr_code' | 'ean_13' | 'ean_8' | 'upc_a' | 'code_128'
