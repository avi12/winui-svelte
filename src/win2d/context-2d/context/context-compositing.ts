import { CanvasGradient, CanvasPattern } from "#src/win2d/context-2d/paint/paint.js";
import { CompositeOperation } from "#src/win2d/context-2d/names.js";
import { withOpacity } from "#src/win2d/context-2d/paint/css-color.js";
import type { CanvasDrawingSession } from "#winui/microsoft/graphics/canvas/CanvasDrawingSession";
import { IDENTITY } from "#src/win2d/geometry/matrix.js";
import { COMPOSITES, SHADOW_BLUR_TO_DEVIATION } from "#src/win2d/context-2d/context/context-values.js";
import type { PaintStyle } from "#src/win2d/context-2d/paint/paint.js";
import type { Paint } from "#src/win2d/canvas/draw.js";
import { fillWith, release, strokeWith } from "#src/win2d/context-2d/paint/paint-calls.js";
import { CanvasGeometry } from "#winui/microsoft/graphics/canvas/geometry/CanvasGeometry";
import type { ICanvasImage } from "#winui/microsoft/graphics/canvas/ICanvasImage";
import { CanvasImageInterpolation } from "#winui/microsoft/graphics/canvas/CanvasImageInterpolation";
import { CanvasComposite } from "#winui/microsoft/graphics/canvas/CanvasComposite";
import { blendModeOf, blendOnto, recordList } from "#src/win2d/context-2d/paint/blend.js";
import type { BlendEffectMode } from "#winui/microsoft/graphics/canvas/effects/BlendEffectMode";
import type { CanvasCommandList } from "#winui/microsoft/graphics/canvas/CanvasCommandList";
import { ShadowEffect } from "#winui/microsoft/graphics/canvas/effects/ShadowEffect";
import { createStrokeStyle } from "#src/win2d/context-2d/paint/stroke-style.js";
import { ContextPaths } from "#src/win2d/context-2d/context/context-paths.js";

/** How a drawing reaches the surface: paint, clip, blend and shadow. */
export class ContextCompositing extends ContextPaths {
  // Paint

  protected resolvePaint(style: PaintStyle) {
    const opacity = this.state.globalAlpha;
    const isGradient = style instanceof CanvasGradient;
    if (isGradient) {
      return {
        paint: style.brush({
          creator: this.surface.device,
          opacity,
          target: {
            cache: this.surface.conicBitmaps,
            matrix: this.state.matrix,
            ...this.surface.size
          }
        }),
        bounds: undefined
      };
    }

    const isPattern = style instanceof CanvasPattern;
    if (isPattern) {
      return style.resolve({
        creator: this.surface.device,
        opacity
      });
    }

    return {
      paint: withOpacity({
        color: style.color,
        opacity
      }),
      bounds: undefined
    };
  }

  // Runs a drawing with a paint, limiting it to where a pattern that does not repeat covers.
  protected withPaint({ session, style, draw }: {
    session: CanvasDrawingSession;
    style: PaintStyle;
    draw: (paint: Paint) => void;
  }) {
    const resolved = this.resolvePaint(style);
    const { bounds } = resolved;
    const isBounded = bounds !== undefined && style instanceof CanvasPattern && !style.isRepeating;
    if (!isBounded) {
      draw(resolved.paint);
      release(resolved.paint);
      return;
    }

    const area = CanvasGeometry.createRectangle(this.surface.device, bounds.x, bounds.y, bounds.width, bounds.height);
    const moved = area.transform(style.transform);
    const layer = session.createLayerWithOpacityAndClipGeometry(1, moved);
    draw(resolved.paint);
    layer.close();
    release(resolved.paint);
    area.close();
    moved.close();
  }

  protected get hasShadow() {
    const { shadowColor, shadowBlur, shadowOffsetX, shadowOffsetY } = this.state;
    return shadowColor.a > 0 && (shadowBlur > 0 || shadowOffsetX !== 0 || shadowOffsetY !== 0);
  }

  // Every drawing sets its own transform, so the identity is set only where one
  // is needed: for the clip's layer, which is in device coordinates.
  protected clipped({ session, run }: {
    session: CanvasDrawingSession;
    run: () => void;
  }) {
    const { clip } = this.state;
    const isUnclipped = clip === undefined;
    if (isUnclipped) {
      run();
      return;
    }

    session.transform = IDENTITY;
    const layer = session.createLayerWithOpacityAndClipGeometry(1, clip);
    run();
    layer.close();
  }

  protected drawComposited({ session, image, offsetX, offsetY, composite }: {
    session: CanvasDrawingSession;
    image: ICanvasImage;
    offsetX: number;
    offsetY: number;
    composite: CompositeOperation;
  }) {
    const bounds = image.getBounds(this.surface.device);
    const isEmpty = !(bounds.width > 0 && bounds.height > 0);
    if (isEmpty) {
      return;
    }

    session.transform = IDENTITY;
    session.drawImageAtCoordsWithSourceRectAndOpacityAndInterpolationAndComposite(
      image,
      bounds.x + offsetX,
      bounds.y + offsetY,
      bounds,
      1,
      CanvasImageInterpolation.Linear,
      COMPOSITES.get(composite) ?? CanvasComposite.SourceOver
    );
  }

  // Runs a drawing through the clip, the shadow and the compositing operation.
  protected emit({ render, composite = this.state.composite, isShadowed = this.hasShadow }: {
    render: (session: CanvasDrawingSession) => void;
    composite?: CompositeOperation;
    isShadowed?: boolean;
  }) {
    const mode = blendModeOf(composite);
    const isBlended = mode !== undefined;
    if (isBlended) {
      this.emitBlended({
        render,
        mode,
        isShadowed
      });
      return;
    }

    const isDirect = composite === CompositeOperation.SOURCE_OVER && !isShadowed;
    this.surface.draw(session => {
      if (isDirect) {
        this.clipped({
          session,
          run: () => render(session)
        });
        return;
      }

      this.emitThroughList({
        session,
        render,
        composite,
        isShadowed
      });
    });
  }

  // The drawing goes to a command list first, because a shadow is an effect of
  // it and a compositing operation combines it with the canvas as a whole. The
  // clip goes on the list for an operation that is not source-over (a layer
  // would hide the canvas from it), and on the canvas for the shadow.
  protected emitThroughList({ session, render, composite, isShadowed }: {
    session: CanvasDrawingSession;
    render: (session: CanvasDrawingSession) => void;
    composite: CompositeOperation;
    isShadowed: boolean;
  }) {
    const isClippedFirst = composite !== CompositeOperation.SOURCE_OVER;
    const list = recordList({
      device: this.surface.device,
      record: listSession => {
        if (isClippedFirst) {
          this.clipped({
            session: listSession,
            run: () => render(listSession)
          });
          return;
        }

        render(listSession);
      }
    });
    const place = () => {
      if (isShadowed) {
        this.drawShadow({
          session,
          list,
          composite
        });
      }

      this.drawComposited({
        session,
        image: list,
        offsetX: 0,
        offsetY: 0,
        composite
      });
    };
    if (isClippedFirst) {
      place();
    } else {
      this.clipped({
        session,
        run: place
      });
    }

    list.close();
  }

  // A blend mode applies to the shadow and then to the shape, each clipped, as
  // two drawings of their own.
  protected emitBlended({ render, mode, isShadowed }: {
    render: (session: CanvasDrawingSession) => void;
    mode: BlendEffectMode;
    isShadowed: boolean;
  }) {
    const device = this.surface.device;
    const list = recordList({
      device,
      record: render
    });
    const blendClipped = (place: (session: CanvasDrawingSession) => void) => {
      const foreground = recordList({
        device,
        record: session => this.clipped({
          session,
          run: () => place(session)
        })
      });
      blendOnto({
        surface: this.surface,
        foreground,
        mode
      });
      foreground.close();
    };
    if (isShadowed) {
      blendClipped(session => this.drawShadow({
        session,
        list,
        composite: CompositeOperation.SOURCE_OVER
      }));
    }

    blendClipped(session => this.drawComposited({
      session,
      image: list,
      offsetX: 0,
      offsetY: 0,
      composite: CompositeOperation.SOURCE_OVER
    }));
    list.close();
  }

  protected drawShadow({ session, list, composite }: {
    session: CanvasDrawingSession;
    list: CanvasCommandList;
    composite: CompositeOperation;
  }) {
    const { shadowColor, shadowBlur, shadowOffsetX, shadowOffsetY, globalAlpha } = this.state;
    const effect = new ShadowEffect();
    effect.source = list;
    effect.blurAmount = shadowBlur / SHADOW_BLUR_TO_DEVIATION;
    effect.shadowColor = withOpacity({
      color: shadowColor,
      opacity: globalAlpha
    });
    this.drawComposited({
      session,
      image: effect,
      offsetX: shadowOffsetX,
      offsetY: shadowOffsetY,
      composite
    });
    effect.close();
  }

  // Fill, stroke, clip

  protected fillGeometryWith({ geometry, style }: {
    geometry: CanvasGeometry;
    style: PaintStyle;
  }) {
    const matrix = this.state.matrix;
    this.emit({
      render: session => {
        session.transform = matrix;
        this.withPaint({
          session,
          style,
          draw: paint => fillWith({
            session,
            geometry,
            paint
          })
        });
      }
    });
    geometry.close();
  }

  protected strokeGeometryWith({ geometry, style }: {
    geometry: CanvasGeometry;
    style: PaintStyle;
  }) {
    const matrix = this.state.matrix;
    const strokeStyle = createStrokeStyle(this.state);
    this.emit({
      render: session => {
        session.transform = matrix;
        this.withPaint({
          session,
          style,
          draw: paint => strokeWith({
            session,
            geometry,
            paint,
            width: this.state.lineWidth,
            style: strokeStyle
          })
        });
      }
    });
    strokeStyle.close();
    geometry.close();
  }
}
