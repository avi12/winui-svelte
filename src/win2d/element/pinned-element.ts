// Keeps something attached to an element while it is in the tree: what the
// sticky and anchor hosts share.

import { keepPinned } from "#src/css/translate/sticky/sticky-lifecycle.js";
import type { StickyElement } from "#src/css/translate/sticky/sticky-lifecycle.js";
import type { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";

/**
 * Attaches to an element when it loads and releases when it unloads.
 *
 * @returns What stops watching and releases.
 */
export function keepElementPinned({ control, attach }: {
  control: FrameworkElement;
  attach: StickyElement["attach"];
}) {
  return keepPinned({
    isLoaded: () => control.isLoaded,
    onLoaded: handler => control.onLoaded(handler),
    onUnloaded: handler => control.onUnloaded(handler),
    onLayoutUpdated: handler => control.onLayoutUpdated(handler),
    attach
  });
}
