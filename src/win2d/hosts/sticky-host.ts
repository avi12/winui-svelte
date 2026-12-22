import { isFrameworkElement } from "#src/win2d/element/element-guard.js";
import { nearestScrollViewer } from "./scroll-host.ts";
import { scrollOffset } from "./scroll-link.ts";
import { ScrollAxis } from "#src/css/parse/conditions/scroll-timeline.js";
import { stickyExpression, StickyParameter, StickyProperty, stickyRange, stuckSides } from "#src/css/translate/sticky/sticky-geometry.js";
import { StuckEdge } from "#src/css/parse/conditions/media.js";
import { publishStuck } from "#src/css/runtime/queries/scroll-state.js";
import { keepElementPinned } from "#src/win2d/element/pinned-element.js";
import type { StickyHost } from "#src/css/translate/sticky/sticky-properties.js";
import type { StickyInsets } from "#src/css/translate/sticky/sticky-write.js";
import { projectAs, releaseProjected } from "#winui/lifetime";
import type { Compositor } from "#winui/microsoft/ui/composition/Compositor";
import type { Visual } from "#winui/microsoft/ui/composition/Visual";
import type { ScrollViewer } from "#winui/microsoft/ui/xaml/controls/ScrollViewer";
import { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";
import { ElementCompositionPreview } from "#winui/microsoft/ui/xaml/hosting/ElementCompositionPreview";
import { VisualTreeHelper } from "#winui/microsoft/ui/xaml/media/VisualTreeHelper";

// What `position: sticky` means in a window: an ExpressionAnimation over the
// scroll viewer's manipulation property set moves the element's Translation, so
// the compositor holds it while the UI thread is idle. The numbers the
// expression reads are measured again only after a layout.

const TRANSLATION = "Translation";
const ZERO = {
  x: 0,
  y: 0,
  z: 0
};
const ORIGIN = {
  x: 0,
  y: 0
};

interface Pinned {
  readonly element: FrameworkElement;
  readonly container: FrameworkElement;
  readonly scroller: ScrollViewer;
}

function geometryOf({ pinned, axis, insets }: {
  pinned: Pinned;
  axis: ScrollAxis;
  insets: StickyInsets;
}) {
  const { element, container, scroller } = pinned;
  const isHorizontal = axis === ScrollAxis.HORIZONTAL;
  const offset = scrollOffset({
    scroller,
    axis
  });
  const position = container.transformToVisual(scroller).transformPoint(ORIGIN);
  const containerStart = (isHorizontal ? position.x : position.y) + offset;
  // Where the layout put the element in its container: its transform to the
  // scroller would carry the Translation this pin gives it, and a refresh
  // while it is held would then measure it where it is held and let it go
  const { actualOffset } = element;
  return {
    start: containerStart + (isHorizontal ? actualOffset.x : actualOffset.y),
    size: isHorizontal ? element.actualWidth : element.actualHeight,
    containerStart,
    containerSize: isHorizontal ? container.actualWidth : container.actualHeight,
    viewport: isHorizontal ? scroller.viewportWidth : scroller.viewportHeight,
    near: isHorizontal ? insets.left : insets.top,
    far: isHorizontal ? insets.right : insets.bottom
  };
}

function pinAxis({ compositor, visual, pinned, axis, insets }: {
  compositor: Compositor;
  visual: Visual;
  pinned: Pinned;
  axis: ScrollAxis;
  insets: StickyInsets;
}) {
  const target = `${TRANSLATION}.${axis === ScrollAxis.HORIZONTAL ? "X" : "Y"}`;
  const numbers = compositor.createPropertySet();
  const written = new Map<string, number>();
  function measure() {
    const geometry = geometryOf({
      pinned,
      axis,
      insets
    });
    return stickyRange(geometry);
  }

  let range = measure();
  function write() {
    for (const property of Object.values(StickyProperty)) {
      const value = range[property];
      const isChanged = written.get(property) !== value;
      if (isChanged) {
        numbers.insertScalar(property, value);
        written.set(property, value);
      }
    }
  }

  function refresh() {
    range = measure();
    write();
  }

  write();
  const animation = compositor.createExpressionAnimation(stickyExpression(axis));
  const scrollProperties = ElementCompositionPreview.getScrollViewerManipulationPropertySet(pinned.scroller);
  animation.setReferenceParameter(StickyParameter.SCROLLER, scrollProperties);
  animation.setReferenceParameter(StickyParameter.PIN, numbers);
  visual.startAnimation(target, animation);
  const isHorizontal = axis === ScrollAxis.HORIZONTAL;
  return {
    refresh,
    // The edges the pin holds the element at now, for `@container scroll-state(stuck: ...)`.
    stuckEdges() {
      const { isNear, isFar } = stuckSides({
        range,
        offset: scrollOffset({
          scroller: pinned.scroller,
          axis
        })
      });
      const nearEdge = isHorizontal ? StuckEdge.LEFT : StuckEdge.TOP;
      const farEdge = isHorizontal ? StuckEdge.RIGHT : StuckEdge.BOTTOM;
      return [...isNear ? [nearEdge] : [], ...isFar ? [farEdge] : []];
    },
    release() {
      visual.stopAnimation(target);
      animation.close();
      numbers.close();
    }
  };
}

function attach({ element, insets }: {
  element: FrameworkElement;
  insets: StickyInsets;
}) {
  const scroller = nearestScrollViewer(element);
  if (scroller === null) {
    return null;
  }

  const pinned = {
    element,
    scroller,
    container: projectAs(VisualTreeHelper.getParent(element), FrameworkElement)
  };
  const visual = ElementCompositionPreview.getElementVisual(element);
  ElementCompositionPreview.setIsTranslationEnabled(element, true);
  visual.properties.insertVector3(TRANSLATION, ZERO);
  const isVertical = insets.top !== null || insets.bottom !== null;
  const isHorizontal = insets.left !== null || insets.right !== null;
  const axes = [
    ...isVertical ? [ScrollAxis.VERTICAL] : [],
    ...isHorizontal ? [ScrollAxis.HORIZONTAL] : []
  ].map(axis => pinAxis({
    compositor: visual.compositor,
    visual,
    pinned,
    axis,
    insets
  }));
  // The UI thread hears where the scroll viewer is as it moves (the compositor moves the
  // element): it says which edges hold the element, for the rules that ask.
  function publish() {
    publishStuck({
      control: element,
      edges: new Set(axes.flatMap(each => each.stuckEdges()))
    });
  }

  const stopViewChanged = scroller.onViewChanged(publish);
  publish();
  return {
    refresh() {
      for (const each of axes) {
        each.refresh();
      }

      publish();
    },
    release() {
      stopViewChanged();
      publishStuck({
        control: element,
        edges: new Set()
      });
      for (const each of axes) {
        each.release();
      }

      visual.properties.insertVector3(TRANSLATION, ZERO);
      releaseProjected(pinned.container);
      releaseProjected(scroller);
    }
  };
}

/** What the CSS runtime pins `position: sticky` elements with in a window. */
export const nativeStickyHost = {
  pin({ control, insets }) {
    if (!isFrameworkElement(control)) {
      throw new TypeError("position: sticky applies to a FrameworkElement");
    }

    return keepElementPinned({
      control,
      attach: () => attach({
        element: control,
        insets
      })
    });
  }
} satisfies StickyHost;
