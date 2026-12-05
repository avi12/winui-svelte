// When a sticky element is pinned: while it is in the tree, measured again
// after a layout, and let go with everything it subscribed. Apart from WinUI so
// the releases are tested under `node --test`.

/** An element pinned to its scroll viewer. */
export interface StickyPin {
  /** Measures again; writes only what changed. */
  refresh(): void;
  release(): void;
}

/** What pinning asks of an element; each subscription returns what removes it. */
export interface StickyElement {
  isLoaded(): boolean;
  onLoaded(handler: () => void): () => void;
  onUnloaded(handler: () => void): () => void;
  onLayoutUpdated(handler: () => void): () => void;
  /** Pins the element where it is now; null when nothing around it scrolls. */
  attach(): StickyPin | null;
}

/** Keeps the element pinned while it is in the tree; returns what lets it go for good. */
export function keepPinned(element: StickyElement) {
  let release: (() => void) | null = null;

  function detach() {
    release?.();
    release = null;
  }

  function attach() {
    const isAttachable = release === null && element.isLoaded();
    const pin = isAttachable ? element.attach() : null;
    if (pin === null) {
      return;
    }

    const stopLayout = element.onLayoutUpdated(() => pin.refresh());
    release = () => {
      stopLayout();
      pin.release();
    };
  }

  const stopLoaded = element.onLoaded(attach);
  // A move to another parent unloads and loads in either order, so the pin is made again where it is.
  const stopUnloaded = element.onUnloaded(() => {
    detach();
    attach();
  });
  attach();
  return () => {
    stopLoaded();
    stopUnloaded();
    detach();
  };
}
