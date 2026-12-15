/** A device, its swap chain and the pipelines made on it. */
export declare class Surface {
  /** Makes a device (WARP when `is_software`, or when there is no hardware one) and a swap chain. */
  constructor(width: number, height: number, isSoftware: boolean)
  /** Shows the swap chain in the panel whose COM pointer this is. */
  attach(panel: bigint): void
  /** Resizes the buffers, in physical pixels, and undoes the panel's composition scale. */
  resize(width: number, height: number, scaleX: number, scaleY: number): void
  /** Compiles the HLSL and returns the pipeline's number. */
  createPipeline(options: PipelineOptions): number
  /** Clears (when `clear` holds RGBA), runs the draws and presents the frame. */
  render(clear: Float32Array | undefined | null, draws: Array<DrawCall>): void
  /** The last frame as RGBA bytes, row by row from the top. */
  readPixels(): Buffer
  /** Takes the swap chain out of its panel and releases the device. */
  destroy(): void
}

/** One draw call of a frame. */
export interface DrawCall {
  /** What `createPipeline` returned. */
  pipeline: number
  /** Vertices per instance. */
  vertexCount: number
  /** How many instances to draw. */
  instanceCount: number
  /** Interleaved vertex attributes, for a pipeline that declares any. */
  vertices?: Float32Array
  /** The constant buffer at register `b0`. */
  uniforms?: Float32Array
}

/** What a pipeline is made from. */
export interface PipelineOptions {
  /** HLSL holding both entry points. */
  code: string
  /** The vertex shader's function. */
  vertexEntryPoint: string
  /** The pixel shader's function. */
  fragmentEntryPoint: string
  /** How vertices make shapes. */
  topology: Topology
  /** How many numbers each vertex attribute has, in `ATTRIB0`, `ATTRIB1` order. */
  attributes: Array<number>
  /** Whether premultiplied colors are blended over what is already drawn. */
  blend: boolean
}

/** How vertices make shapes, with WebGPU's names. */
export type Topology = 'point-list' | 'line-list' | 'line-strip' | 'triangle-list' | 'triangle-strip'
