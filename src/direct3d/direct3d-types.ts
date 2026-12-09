import type { Topology } from "#direct3d-native";

/** How vertices make shapes, as WebGPU's `GPUPrimitiveTopology`. */
export const PrimitiveTopology = {
  POINT_LIST: "point-list",
  LINE_LIST: "line-list",
  LINE_STRIP: "line-strip",
  TRIANGLE_LIST: "triangle-list",
  TRIANGLE_STRIP: "triangle-strip"
} as const satisfies Record<string, Topology>;

/** How vertices make shapes. */
export type PrimitiveTopology = typeof PrimitiveTopology[keyof typeof PrimitiveTopology];

/** The type of one vertex attribute, as WebGPU's `GPUVertexFormat`. */
export const VertexFormat = {
  FLOAT32: "float32",
  FLOAT32X2: "float32x2",
  FLOAT32X3: "float32x3",
  FLOAT32X4: "float32x4"
} as const;

/** The type of one vertex attribute. */
export type VertexFormat = typeof VertexFormat[keyof typeof VertexFormat];

/** What `createRenderPipeline` takes. */
export interface RenderPipelineDescriptor {
  /** HLSL (shader model 5) holding both entry points; uniforms are the `cbuffer` at `b0`. */
  readonly code: string;
  readonly vertex?: {
    /** Defaults to `vs_main`. */
    readonly entryPoint?: string;
    /** The interleaved attributes of a vertex, read in the shader as `ATTRIB0`, `ATTRIB1`... */
    readonly attributes?: readonly VertexFormat[];
  };
  readonly fragment?: {
    /** Defaults to `ps_main`. */
    readonly entryPoint?: string;
  };
  /** Defaults to a triangle list. */
  readonly topology?: PrimitiveTopology;
  /** Whether premultiplied colors are blended over what is already drawn. */
  readonly blend?: boolean;
}

/** A compiled pipeline of one context. */
export interface RenderPipeline {
  readonly id: number;
}

/** One draw of a frame. */
export interface Draw {
  readonly pipeline: RenderPipeline;
  readonly vertexCount: number;
  /** Defaults to 1. */
  readonly instanceCount?: number;
  /** Interleaved vertex attributes, for a pipeline that declares any. */
  readonly vertices?: Float32Array;
  /** The constant buffer at register `b0`. */
  readonly uniforms?: Float32Array;
}

/** One frame. */
export interface Frame {
  /** The color to clear to, as red, green, blue and alpha from 0 to 1; omit to draw over the last frame. */
  readonly clearValue?: readonly [number, number, number, number];
  readonly draws?: readonly Draw[];
}

/** A size in DIPs and the number of pixels per DIP. */
export interface SurfaceSize {
  readonly width?: number;
  readonly height?: number;
  readonly scale?: number;
}
