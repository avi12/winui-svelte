import { requireFrameworkElement } from "#src/win2d/element/element-guard.js";
import type { Edges, IntoViewHost } from "#src/css/translate/scroll/scroller/into-view-properties.js";
import { isMotionReducedBySystem } from "#src/window/media/reduced-motion.js";
import { identityOf } from "#src/winrt/native-identity.js";
import { projectAs } from "#winui/lifetime";
import { ScrollViewer } from "#winui/microsoft/ui/xaml/controls/ScrollViewer";
import { BringIntoViewOptions } from "#winui/microsoft/ui/xaml/BringIntoViewOptions";
import type { BringIntoViewRequestedEventArgs } from "#winui/microsoft/ui/xaml/BringIntoViewRequestedEventArgs";
import { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";

// The scrolling into view of `scroll-margin`, `scroll-padding`,
// `scroll-behavior` and `scroll-initial-target`. BringIntoViewRequested bubbles
// from the element asked for to the scroll viewer, which scrolls to the
// rectangle the event then says: the element grows it by its margin, and the
// scroll viewer's content by the padding of the scroll viewer.

type Adjust = (args: BringIntoViewRequestedEventArgs) => void;

const APPLIES = "scrolling into view applies";

function grow({ args, edges }: {
  args: BringIntoViewRequestedEventArgs;
  edges: Edges;
}) {
  const { x, y, width, height } = args.targetRect;
  args.targetRect = {
    x: x - edges.left,
    y: y - edges.top,
    width: width + edges.left + edges.right,
    height: height + edges.top + edges.bottom
  };
}

function onceLoaded({ element, run }: {
  element: FrameworkElement;
  run: () => (() => void) | null;
}) {
  let undo: (() => void) | null = null;
  function start() {
    undo?.();
    undo = run();
  }

  if (element.isLoaded) {
    start();
  }

  const unsubscribe = element.onLoaded(start);
  return () => {
    unsubscribe();
    undo?.();
  };
}

// Hears the requests of everything in a scroll viewer before the scroll viewer does, on its content.
function onContentRequests({ scroller, adjust }: {
  scroller: object;
  adjust: Adjust;
}) {
  return onceLoaded({
    element: requireFrameworkElement({
      value: scroller,
      applies: APPLIES
    }),
    run() {
      const { content } = projectAs(scroller, ScrollViewer);
      const isEmpty = content === null || content === undefined;
      // The content reads as a bare object, which has no events until it is projected
      return isEmpty ? null : projectAs(content, FrameworkElement).onBringIntoViewRequested((_sender, args) => adjust(args));
    }
  });
}

/** What the CSS runtime adjusts the scrolling into view of an element with. */
export const intoViewHost = {
  leaveRoom({ control, edges }) {
    const own = identityOf(control);
    return requireFrameworkElement({
      value: control,
      applies: APPLIES
    }).onBringIntoViewRequested((_sender, args) => {
      const isOwn = identityOf(args.targetElement) === own;
      if (isOwn) {
        grow({
          args,
          edges
        });
      }
    });
  },
  keepRoom: ({ scroller, edges }) => onContentRequests({
    scroller,
    adjust: args => grow({
      args,
      edges
    })
  }),
  glide: ({ scroller, isSmooth }) => onContentRequests({
    scroller,
    adjust(args) {
      args.animationDesired = isSmooth && !isMotionReducedBySystem();
    }
  }),
  showFirst(control) {
    const element = requireFrameworkElement({
      value: control,
      applies: APPLIES
    });
    let isShown = false;
    return onceLoaded({
      element,
      run() {
        if (isShown) {
          return null;
        }

        isShown = true;
        // The scroll viewer around it loads after it, and has measured its content once the tree is in place
        const timer = setTimeout(() => {
          const options = new BringIntoViewOptions();
          options.animationDesired = false;
          options.verticalAlignmentRatio = 0;
          options.horizontalAlignmentRatio = 0;
          element.startBringIntoView(options);
        });
        return () => clearTimeout(timer);
      }
    });
  }
} satisfies IntoViewHost;
