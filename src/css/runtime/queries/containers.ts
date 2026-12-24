import type { Viewport } from "#src/css/parse/conditions/media.js";
import { identityOf } from "#src/winrt/native-identity.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import { containerStates } from "./container-states.ts";
import { watchStuck } from "./scroll-state.ts";

/** What a query asks a container about, which says the kind of container it looks for. */
export const Asks = {
  SIZE: "size",
  STUCK: "stuck",
  SCROLL: "scroll",
  /** Only whether there is a container of this name. */
  NAME: "name"
} as const;

/** What a query asks a container about. */
export type Asks = typeof Asks[keyof typeof Asks];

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

const KIND_ASKED: ReadonlyMap<string, ContainerKind> = new Map<string, ContainerKind>([
  [Asks.SIZE, ContainerKind.SIZE],
  [Asks.STUCK, ContainerKind.SCROLL_STATE],
  [Asks.SCROLL, ContainerKind.SCROLL_STATE]
]);

/** The key a query watches its container by: what it asks about, and the container's name. */
export function containerKey({ asks, name }: {
  asks: Asks;
  name: string;
}) {
  return `${asks}${KEY_SEPARATOR}${name}`;
}

function parseKey(key: string) {
  const separator = key.indexOf(KEY_SEPARATOR);
  return {
    asks: key.slice(0, separator),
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

/** Whether an element is a container of this name, whatever its kind. */
export function isContainerNamed({ control, name }: {
  control: object;
  name: string;
}) {
  const registered = containers.get(identityOf(control));
  return registered !== undefined && isNamed({
    names: registered.names,
    name
  });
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
  const { asks, name } = parseKey(key);
  const kind = KIND_ASKED.get(asks);
  let ancestor = native.read({
    control,
    property: "parent"
  });
  while (isObject(ancestor)) {
    const registered = containers.get(identityOf(ancestor));
    const isMatch = registered !== undefined && (kind === undefined || registered.kinds.has(kind)) && isNamed({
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

  /** The container this name finds for what is asked, or null. */
  find(input: {
    asks: Asks;
    name: string;
  }) {
    return this.watched.get(containerKey(input))?.container ?? null;
  }

  /** The size of the size container this name finds, or null. */
  sizeOf(name: string) {
    const container = this.find({
      asks: Asks.SIZE,
      name
    });
    return container === null ? null : sizeOfContainer({
      container,
      native: this.native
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
    const isUnchanged = known !== undefined && container !== null
      && identityOf(known.container) === identityOf(container);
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

    this.watched.set(key, {
      container,
      unwatch: this.listen({
        asks: parseKey(key).asks,
        container
      })
    });
  }

  private listen({ asks, container }: {
    asks: string;
    container: object;
  }) {
    const handler = this.refresh;
    const isStuckAsked = asks === Asks.STUCK;
    if (isStuckAsked) {
      return watchStuck({
        control: container,
        handler
      });
    }

    const isScrollAsked = asks === Asks.SCROLL;
    if (isScrollAsked) {
      return containerStates?.watchScroll({
        container,
        native: this.native,
        handler
      }) ?? null;
    }

    return asks === Asks.SIZE ? this.native.subscribe(container, "SizeChanged", handler) : null;
  }

  private waitForTree() {
    const isWaiting = this.unwatchLoaded !== null;
    if (isWaiting) {
      return;
    }

    this.unwatchLoaded = this.native.subscribe(this.control, "Loaded", this.refresh);
  }
}
