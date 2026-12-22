import type { Viewport } from "#src/css/parse/conditions/media.js";
import { identityOf } from "#src/winrt/native-identity.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import type { StuckEdge } from "#src/css/parse/conditions/media.js";
import { isStuck, watchStuck } from "./scroll-state.ts";

/** What finding and watching a container needs of WinUI: the seam's `read` and `subscribe`. */
export interface ContainerNative {
  read(input: {
    control: object;
    property: string;
  }): NativeValue;
  subscribe(control: object, event: string, handler: () => void): (() => void) | null;
}

/** What a container answers about (`container-type`): its size, or its scroll state. */
export const ContainerKind = {
  SIZE: "size",
  SCROLL_STATE: "scroll-state"
} as const;

/** What a container answers about. */
export type ContainerKind = typeof ContainerKind[keyof typeof ContainerKind];

const NAME_SEPARATOR = " ";
const ANY_NAME = "";
const KEY_SEPARATOR = "/";
// The elements whose style makes them a container (`container-type`), with their names and kinds.
const containers = new Map<unknown, {
  readonly control: object;
  readonly names: string;
  readonly kinds: ReadonlySet<ContainerKind>;
}>();

/** The key a query watches its container by: what it asks about, and the container's name. */
export function containerKey({ kind, name }: {
  kind: ContainerKind;
  name: string;
}) {
  return `${kind}${KEY_SEPARATOR}${name}`;
}

function parseKey(key: string) {
  const separator = key.indexOf(KEY_SEPARATOR);
  const kind = key.slice(0, separator) === ContainerKind.SCROLL_STATE ? ContainerKind.SCROLL_STATE : ContainerKind.SIZE;
  return {
    kind,
    name: key.slice(separator + 1)
  };
}

function isObject(value: NativeValue): value is object {
  return typeof value === "object" && value !== null;
}

/**
 * Makes `control` a container of these kinds under these names (space
 * separated; empty for none); returns what undoes it.
 */
export function registerContainer({ control, names, kinds }: {
  control: object;
  names: string;
  kinds: ReadonlySet<ContainerKind>;
}) {
  const identity = identityOf(control);
  containers.set(identity, {
    control,
    names,
    kinds
  });
  return () => {
    containers.delete(identity);
  };
}

function isNamed({ names, name }: {
  names: string;
  name: string;
}) {
  return name === ANY_NAME || names.split(NAME_SEPARATOR).includes(name);
}

/**
 * The nearest ancestor of `control` that is a container with this name (any
 * container for an empty name), as the control that was registered: what
 * `parent` reads is a bare DependencyObject.
 */
function containerOf({ control, key, native }: {
  control: object;
  key: string;
  native: ContainerNative;
}) {
  const { kind, name } = parseKey(key);
  let ancestor = native.read({
    control,
    property: "parent"
  });
  while (isObject(ancestor)) {
    const registered = containers.get(identityOf(ancestor));
    const isMatch = registered !== undefined && registered.kinds.has(kind) && isNamed({
      names: registered.names,
      name
    });
    if (isMatch) {
      return registered.control;
    }

    ancestor = native.read({
      control: ancestor,
      property: "parent"
    });
  }

  return null;
}

/** The size of a container in px, or null while it has none. */
function sizeOfContainer({ container, native }: {
  container: object;
  native: ContainerNative;
}) {
  const width = native.read({
    control: container,
    property: "actualWidth"
  });
  const height = native.read({
    control: container,
    property: "actualHeight"
  });
  const isSized = typeof width === "number" && typeof height === "number";
  return isSized ? {
    width,
    height
  } satisfies Viewport : null;
}

interface Watched {
  container: object;
  unwatch: (() => void) | null;
}

/**
 * Follows the containers an element's `@container` rules ask about: the nearest
 * one by kind and name, its size or scroll state, and when it changes. An element not yet in the tree
 * has no container, so it asks again when it is loaded.
 */
export class ContainerWatch {
  private readonly control: object;
  private readonly native: ContainerNative;
  private readonly refresh: () => void;
  private readonly watched = new Map<string, Watched>();
  private unwatchLoaded: (() => void) | null = null;

  constructor({ control, native, refresh }: {
    control: object;
    native: ContainerNative;
    refresh: () => void;
  }) {
    this.control = control;
    this.native = native;
    this.refresh = refresh;
  }

  /** Watches the containers of exactly these keys (`containerKey`). */
  sync(keys: ReadonlySet<string>) {
    for (const [key, entry] of this.watched) {
      const isWanted = keys.has(key);
      if (!isWanted) {
        entry.unwatch?.();
        this.watched.delete(key);
      }
    }

    for (const key of keys) {
      this.watch(key);
    }
  }

  /** The size of the size container this name finds, or null. */
  sizeOf(name: string) {
    const key = containerKey({
      kind: ContainerKind.SIZE,
      name
    });
    const entry = this.watched.get(key);
    return entry === undefined ? null : sizeOfContainer({
      container: entry.container,
      native: this.native
    });
  }

  /** Whether the scroll-state container this name finds is stuck at the edge; false when there is none. */
  isStuckAt({ name, edge }: {
    name: string;
    edge: StuckEdge;
  }) {
    const key = containerKey({
      kind: ContainerKind.SCROLL_STATE,
      name
    });
    const entry = this.watched.get(key);
    return entry !== undefined && isStuck({
      control: entry.container,
      edge
    });
  }

  /** Stops listening. */
  dispose() {
    this.sync(new Set());
    this.unwatchLoaded?.();
    this.unwatchLoaded = null;
  }

  private watch(key: string) {
    const container = containerOf({
      control: this.control,
      key,
      native: this.native
    });
    const known = this.watched.get(key);
    const isSameContainer = known !== undefined && container !== null
      && identityOf(known.container) === identityOf(container);
    const isUnchanged = isSameContainer;
    if (isUnchanged) {
      return;
    }

    known?.unwatch?.();
    this.watched.delete(key);

    const isMissing = container === null;
    if (isMissing) {
      this.waitForTree();
      return;
    }

    const isScrollState = parseKey(key).kind === ContainerKind.SCROLL_STATE;
    this.watched.set(key, {
      container,
      unwatch: isScrollState ? watchStuck({
        control: container,
        handler: this.refresh
      }) : this.native.subscribe(container, "SizeChanged", this.refresh)
    });
  }

  private waitForTree() {
    const isWaiting = this.unwatchLoaded !== null;
    if (isWaiting) {
      return;
    }

    this.unwatchLoaded = this.native.subscribe(this.control, "Loaded", this.refresh);
  }
}
