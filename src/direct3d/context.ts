import { PrimitiveTopology, VertexFormat } from "./direct3d-types.ts";
import type { Frame, RenderPipelineDescriptor, SurfaceSize } from "./direct3d-types.ts";
import { direct3dNative } from "./native.ts";
import { DynWinRtValue } from "@microsoft/dynwinrt";
import { DynComRawPointer } from "@microsoft/dynwinrt/com/unsafe/raw";
import { nativeControl } from "#src/renderer/host/control.js";
import type { SwapChainPanel } from "#winui/microsoft/ui/xaml/controls/SwapChainPanel";

const NUMBERS_PER_FORMAT = {
  [VertexFormat.FLOAT32]: 1,
  [VertexFormat.FLOAT32X2]: 2,
  [VertexFormat.FLOAT32X3]: 3,
  [VertexFormat.FLOAT32X4]: 4
} as const;

/** What `createDirect3DContext` takes. */
export interface Direct3DContextOptions extends SurfaceSize {
  /** A `SwapChainPanel`, or what `{@attach}` on one gives; omit to draw off screen. */
  readonly panel?: object;
  /** Whether to draw with the software adapter (WARP), as WebGPU's option of the same name. */
  readonly forceFallbackAdapter?: boolean;
}

function isSwapChainPanel(value: object): value is SwapChainPanel {
  return "compositionScaleX" in value;
}

function panelOf(node: object) {
  const control = nativeControl(node) ?? node;
  const isPanel = typeof control === "object" && isSwapChainPanel(control);
  if (!isPanel) {
    throw new TypeError("createDirect3DContext: the panel is not a SwapChainPanel");
  }

  return control;
}

function addressOf(panel: SwapChainPanel) {
  const value: unknown = "_obj" in panel && panel._obj;
  const isCom = value instanceof DynWinRtValue;
  if (!isCom) {
    throw new TypeError("createDirect3DContext: the panel has no native object");
  }

  return DynComRawPointer.fromManagedBorrowed(value).address;
}

// A panel not laid out yet is 0 wide, and a swap chain holds at least one pixel
function pixelsOf({ panel, width, height, scale }: SurfaceSize & { panel: SwapChainPanel | undefined }) {
  const scaleX = scale ?? panel?.compositionScaleX ?? 1;
  const scaleY = scale ?? panel?.compositionScaleY ?? 1;
  return {
    width: Math.max(1, Math.round((width ?? panel?.actualWidth ?? 0) * scaleX)),
    height: Math.max(1, Math.round((height ?? panel?.actualHeight ?? 0) * scaleY)),
    scaleX,
    scaleY
  };
}

/**
 * A Direct3D 11 context on a `SwapChainPanel`, shaped like a small WebGPU: compile HLSL
 * pipelines, then `render` frames. Call `destroy` when the panel goes away; returning
 * `() => context.destroy()` from `{@attach}` does that, and makes a hot swap start afresh.
 *
 * @param options - The panel, a size in DIPs (the panel's by default) and the adapter.
 * @returns The context.
 * @throws {TypeError} When the panel is not a `SwapChainPanel`.
 * @throws {Error} When there is no Direct3D device.
 */
export function createDirect3DContext({ panel: node, forceFallbackAdapter: isFallbackForced = false, ...size }: Direct3DContextOptions = {}) {
  const panel = node && panelOf(node);
  const initial = pixelsOf({
    ...size,
    panel
  });
  const native = direct3dNative();
  const surface = new native.Surface(initial.width, initial.height, isFallbackForced);
  let current = initial;

  function configure(next: SurfaceSize = {}) {
    current = pixelsOf({
      ...next,
      panel
    });
    surface.resize(current.width, current.height, current.scaleX, current.scaleY);
  }

  if (panel) {
    surface.attach(addressOf(panel));
    configure(size);
  }

  return {
    /** Resizes to a new size in DIPs, by default the panel's: call it from `onsizechanged`. */
    configure,
    /** Compiles a pipeline; a shader error is thrown with the compiler's message. */
    createRenderPipeline({ code, vertex, fragment, topology = PrimitiveTopology.TRIANGLE_LIST, blend: isBlended = false }: RenderPipelineDescriptor) {
      return {
        id: surface.createPipeline({
          code,
          vertexEntryPoint: vertex?.entryPoint ?? "vs_main",
          fragmentEntryPoint: fragment?.entryPoint ?? "ps_main",
          attributes: (vertex?.attributes ?? []).map(format => NUMBERS_PER_FORMAT[format]),
          topology,
          blend: isBlended
        })
      };
    },
    /** Draws a frame and presents it. */
    render({ clearValue, draws = [] }: Frame) {
      surface.render(
        clearValue && new Float32Array(clearValue), draws.map(({ pipeline, instanceCount = 1, ...draw }) => ({
        ...draw,
        pipeline: pipeline.id,
        instanceCount
      }))
      );
    },
    /** The surface's size in pixels and its pixels per DIP, as the last `configure` set them. */
    get size() {
      return {
        width: current.width,
        height: current.height,
        scale: current.scaleX
      };
    },
    /** The last frame as RGBA pixels, row by row from the top, as `ImageData` holds them. */
    readPixels() {
      return {
        width: current.width,
        height: current.height,
        data: new Uint8ClampedArray(surface.readPixels())
      };
    },
    /** Takes the swap chain out of the panel and releases the device. */
    destroy() {
      surface.destroy();
    }
  };
}

/** What `createDirect3DContext` returns. */
export type Direct3DContext = ReturnType<typeof createDirect3DContext>;
