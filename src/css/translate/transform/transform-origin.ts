import type { WriteContext } from "#src/css/translate/engine/property-kit.js";

const PERCENT_SCALE = 100;
export const ORIGIN_TARGET = "origin";

/**
 * The write that sets only RenderTransformOrigin, for an element whose
 * RenderTransform is in use (WinUI refuses CenterPoint then).
 */
export const RENDER_ORIGIN_TARGET = "render-origin";

/** The separator between the horizontal and the vertical coordinate of an origin. */
export const AXIS_SEPARATOR = ",";

/** CSS's default `transform-origin`: the element's centre. */
export const DEFAULT_ORIGIN = "50%,50%";

/** Where an element's transforms pivot, in the two units WinUI's properties take. */
interface ElementOrigin {
  absolute: {
    x: number;
    y: number;
    z: number;
  };
  relative: {
    x: number;
    y: number;
  };
}

// One coordinate in pixels and as a fraction of the size (0 until the element has one).
function resolveCoordinate({ text, size }: {
  text: string;
  size: number;
}) {
  const amount = Number.parseFloat(text);
  const isPercent = text.endsWith("%");
  if (isPercent) {
    return {
      pixels: amount / PERCENT_SCALE * size,
      fraction: amount / PERCENT_SCALE
    };
  }

  return {
    pixels: amount,
    fraction: size === 0 ? 0 : amount / size
  };
}

/**
 * The point `value` (as `parseTransformOrigin` wrote it) names in an element of
 * this size: `absolute` in device-independent pixels from its top-left corner
 * (what CenterPoint takes), `relative` as fractions of its size (what
 * RenderTransformOrigin takes).
 */
export function resolveTransformOrigin({ value, width, height }: {
  value: string;
  width: number;
  height: number;
}) {
  const [horizontal = "50%", vertical = "50%", depth = "0"] = value.split(AXIS_SEPARATOR);
  const x = resolveCoordinate({
    text: horizontal,
    size: width
  });
  const y = resolveCoordinate({
    text: vertical,
    size: height
  });
  return {
    absolute: {
      x: x.pixels,
      y: y.pixels,
      z: Number.parseFloat(depth)
    },
    relative: {
      x: x.fraction,
      y: y.fraction
    }
  } satisfies ElementOrigin;
}

/** An element's size, in device-independent pixels. */
export interface ElementSize {
  readonly width: number;
  readonly height: number;
}

/**
 * Calls `place` with the element's size now and whenever it changes. A
 * CenterPoint set inside the layout pass (SizeChanged) leaves the composition
 * animations started on the element after it (element.animate() of opacity,
 * translate and scale) running unseen, so a change is placed once the layout
 * pass is over.
 */
export function followSize({ context, place }: {
  context: Pick<WriteContext, "control" | "native">;
  place(size: ElementSize): void;
}) {
  const { native, control } = context;
  function size(property: string) {
    return Number(
      native.read({
        control,
        property
      }) ?? 0
    );
  }

  function placeNow() {
    place({
      width: size("actualWidth"),
      height: size("actualHeight")
    });
  }

  let pending: ReturnType<typeof setTimeout> | null = null;
  function placeAfterLayout() {
    pending ??= setTimeout(() => {
      pending = null;
      placeNow();
    });
  }

  placeNow();
  const unsubscribe = native.subscribe(control, "SizeChanged", placeAfterLayout);
  return () => {
    unsubscribe?.();
    clearTimeout(pending ?? undefined);
  };
}

function pivot({ context, hasCenterPoint }: {
  context: WriteContext;
  hasCenterPoint: boolean;
}) {
  const { native, control, value } = context;
  return followSize({
    context,
    place(size) {
      const { absolute, relative } = resolveTransformOrigin({
        value,
        ...size
      });
      // WinUI refuses CenterPoint on an element whose RenderTransformOrigin is in use, so the
      // composition properties (scale, rotate) set the first and a RenderTransform the second.
      native.assign(
        control, hasCenterPoint ? { centerPoint: absolute } : { renderTransformOrigin: relative }
      );
    }
  });
}

/** The `origin` write: CenterPoint and RenderTransformOrigin follow the element's size. */
export function pivotAbout(context: WriteContext) {
  return pivot({
    context,
    hasCenterPoint: true
  });
}

/** The `render-origin` write: RenderTransformOrigin follows the element's size. */
export function pivotRenderTransform(context: WriteContext) {
  return pivot({
    context,
    hasCenterPoint: false
  });
}
