// What a panel's own layout logic (a Grid's implicit tracks) listens to: the
// children the renderer placed in it, and the tracks a style or prop defined.
// The watcher is registered by the panel's component, so an app that has no
// such panel bundles nothing more than this map and one call.

/** What a panel's watcher does when its children change, or its explicit tracks are defined anew. */
interface PanelWatcher {
  onChildren(): void;
  onTracks(): void;
}

const watchers = new WeakMap<object, PanelWatcher>();

/** Has `watcher` told when the panel `control`'s children or tracks change; returns the function that stops it. */
export function watchPanel({ control, watcher }: {
  control: object;
  watcher: PanelWatcher;
}) {
  watchers.set(control, watcher);
  return () => {
    watchers.delete(control);
  };
}

/** Tells the panel's watcher, if it has one, that its children changed. */
export function childrenChanged(control: object) {
  watchers.get(control)?.onChildren();
}

/** Tells the panel's watcher, if it has one, that its explicit tracks were defined anew. */
export function tracksChanged(control: object) {
  watchers.get(control)?.onTracks();
}
