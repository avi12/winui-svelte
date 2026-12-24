// The elements that are anchors, by name, and the ones that keep a name to what
// is inside them (`anchor-scope`). Apart from WinUI: an element is known by the
// identity the host gives it, and its ancestors by the host's walk.

/** What the registry asks of the tree. */
export interface AnchorTree {
  /** What tells one element from another, whatever object stands for it. */
  identityOf(element: object): unknown;
  /** The element and what it is in, nearest first. */
  ancestorsOf(element: object): Iterable<object>;
}

const ALL = "all";

/** The registry of a window's anchors. */
export function createAnchorRegistry(tree: AnchorTree) {
  const anchors = new Map<unknown, {
    readonly element: object;
    readonly names: ReadonlySet<string>;
  }>();
  const scopes = new Map<unknown, ReadonlySet<string>>();
  const watchers = new Set<() => void>();

  function notify() {
    for (const watcher of watchers) {
      watcher();
    }
  }

  // The nearest element around that keeps the name to itself, or null for the whole window.
  function scopeOf({ element, name }: {
    element: object;
    name: string;
  }) {
    for (const ancestor of tree.ancestorsOf(element)) {
      const identity = tree.identityOf(ancestor);
      const names = scopes.get(identity);
      const isScope = names?.has(name) === true || names?.has(ALL) === true;
      if (isScope) {
        return identity;
      }
    }

    return null;
  }

  return {
    /** Makes an element an anchor under these names; returns what undoes it. */
    addAnchor({ element, names }: {
      element: object;
      names: readonly string[];
    }) {
      const identity = tree.identityOf(element);
      anchors.set(identity, {
        element,
        names: new Set(names)
      });
      notify();
      return () => {
        anchors.delete(identity);
        notify();
      };
    },
    /** Keeps these names (or `all`) to what is inside an element; returns what undoes it. */
    addScope({ element, names }: {
      element: object;
      names: readonly string[];
    }) {
      const identity = tree.identityOf(element);
      scopes.set(identity, new Set(names));
      notify();
      return () => {
        scopes.delete(identity);
        notify();
      };
    },
    /** The anchor an element means by a name: the last one in the same scope, as in CSS; null for none. */
    find({ element, name }: {
      element: object;
      name: string;
    }) {
      const named = [...anchors.values()].filter(({ names }) => names.has(name));
      const isUnknown = named.length === 0;
      if (isUnknown) {
        return null;
      }

      const scope = scopeOf({
        element,
        name
      });
      return named.findLast(anchor => scopeOf({
        element: anchor.element,
        name
      }) === scope)?.element ?? null;
    },
    /** Hears of an anchor or a scope that comes or goes; returns what stops it. */
    watch(watcher: () => void) {
      watchers.add(watcher);
      return () => {
        watchers.delete(watcher);
      };
    }
  };
}

