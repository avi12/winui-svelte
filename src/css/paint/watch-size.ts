// When a Background painted from an element's size is painted again: only when
// what it would paint has changed.

/** What to paint on a box: `key` names the result, `create` makes it. */
export interface Painting<Brush> {
  readonly key: string;
  create(): Brush;
}

/**
 * Paints now (once the element has a size) and after each resize that changes
 * the painting's key; returns what stops watching.
 */
export function watchSize<Brush>({ size, subscribe, paintingOf, show }: {
  size(): {
    width: number;
    height: number;
  };
  subscribe(handler: () => void): () => void;
  paintingOf(box: {
    width: number;
    height: number;
  }): Painting<Brush>;
  show(brush: Brush): void;
}) {
  let shown = "";
  function paint() {
    const { width, height } = size();
    const hasArea = width > 0 && height > 0;
    if (!hasArea) {
      return;
    }

    const painting = paintingOf({
      width,
      height
    });
    const isShown = painting.key === shown;
    if (!isShown) {
      show(painting.create());
      shown = painting.key;
    }
  }
  paint();
  return subscribe(paint);
}
