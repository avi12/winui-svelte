import { isKeyOf } from "#src/components/xaml/owner-modules.js";
import type { DerivedSource, SvelteInternals } from "#src/dev/component-swap/internals.js";
import { LINK_FOLLOWER } from "#src/dev/component-swap/link-slot.js";
import type { LinkFollower, RowPlacer } from "#src/dev/component-swap/link-slot.js";
import { createPropLinks } from "./prop-links.ts";

// What a component is given as its props under the dev server: an object that
// stands for the props its parent passes now. When the parent is saved and the
// component moves under the new version, only what the object stands for
// changes. Each prop is read through a derived of its own, so an effect whose
// prop has the same value under the new version does not run again.

interface Reader {
  readonly derived: DerivedSource;

  /** Whether the next computation may be due to other props only, not to a change of state. */
  isRepointed: boolean;
}

// The props a parent passes, with the symbol that stands in them for each one
// the component goes on with: an attachment's is a new one in each version.
interface GivenProps {
  readonly given: object;
  readonly symbols: ReadonlyMap<PropertyKey, PropertyKey>;
}

/** The props object of one component instance, through all versions of its parent. */
export interface LiveProps {
  /** What the component gets. */
  readonly props: object;

  /** The props its parent passes now. */
  readonly current: object;

  /** Whether an instance that follows the present props can go on with others. */
  readonly canTake: (next: object) => boolean;

  /** Whether the parent binds a prop now; what reads it runs again when that changes. */
  readonly isBound: (key: PropertyKey) => boolean;

  /** Makes the object stand for other props. */
  readonly repoint: (next: object) => void;
}

// Only a component with a legacy <slot> reads it, once, as it is made
const SLOTS_KEY = "$$slots";
const FOLLOWER = Symbol.for(LINK_FOLLOWER);

function isSymbol(key: PropertyKey) {
  return typeof key === "symbol";
}

function isGivenProps(value: unknown): value is GivenProps {
  return typeof value === "object" && value !== null && "given" in value;
}

function isObjectLike(value: unknown) {
  return typeof value === "function" || typeof value === "object" && value !== null;
}

function valueIn({ props, key }: { readonly props: object; readonly key: PropertyKey }) {
  const value: unknown = isKeyOf(props, key) ? props[key] : undefined;
  return value;
}

function keysOf(props: object) {
  return [...Object.getOwnPropertyNames(props), ...Object.getOwnPropertySymbols(props)];
}

// Which props the component is given, and which of them are bound.
function shapeOf(props: object) {
  const keys = keysOf(props);
  const named = keys.filter(key => !isSymbol(key)).map(key => {
    const isBound = Object.getOwnPropertyDescriptor(props, key)?.set !== undefined;
    return `${String(key)} ${isBound}`;
  });
  return [...named.sort(), keys.length].join("\n");
}

function makeReader({ svelte, compute }: {
  readonly svelte: SvelteInternals;
  readonly compute: () => unknown;
}) {
  const derived = svelte.detached(() => svelte.derived(compute));
  const reader: Reader = {
    derived,
    isRepointed: false
  };
  // An object that changed in place counts as changed, unless only the parent's version did
  derived.equals = value => {
    const isComparable = reader.isRepointed || !isObjectLike(value);
    reader.isRepointed = false;
    return isComparable && value === derived.v;
  };
  return reader;
}

/** The props of a component that is made again with each version of its parent: those it is given. */
export function plainProps(props: object) {
  const plain: LiveProps = {
    props,
    current: props,
    canTake: () => false,
    isBound: () => false,
    repoint() {}
  };
  return plain;
}

// One for each component on screen: what few of them need is made when asked for
class LiveInstance implements LiveProps {
  readonly props: object;
  private given: GivenProps;
  private readonly svelte: SvelteInternals;
  private readonly placeRows: () => RowPlacer;
  private readonly target: ReturnType<SvelteInternals["source"]>;
  private readonly readers = new Map<PropertyKey, Reader>();
  private removedSnippets: Set<string> | undefined;
  private isSlotted = false;
  // What reads which props there are: made with the first that does
  private shape: ReturnType<SvelteInternals["source"]> | undefined;
  private shapeVersion = 0;
  private links: ReturnType<typeof createPropLinks> | undefined;
  // While a link runs for what is new, no other prop is there
  private linked: ReadonlySet<PropertyKey> | undefined;

  constructor({ svelte, props, placeRows }: LivePropsOptions) {
    this.svelte = svelte;
    this.placeRows = placeRows;
    this.given = {
      given: props,
      symbols: NO_SYMBOLS
    };
    this.target = svelte.source(this.given);
    this.props = new Proxy(this, PROPS_HANDLER);
  }

  get current() {
    return this.given.given;
  }

  private actualKey(key: PropertyKey) {
    const { symbols } = this.given;
    return symbols === NO_SYMBOLS ? key : symbols.get(key) ?? key;
  }

  // Nothing follows what a script or an event handler reads
  private isTracked() {
    return this.svelte.activeReaction !== null && !this.svelte.isUntracking;
  }

  exposedKeys() {
    this.followShape();

    if (this.given.symbols === NO_SYMBOLS) {
      return keysOf(this.current);
    }

    const exposed = new Map([...this.given.symbols].map(([shown, actual]) => [actual, shown]));
    return keysOf(this.current).map(key => {
      const shown = exposed.get(key);
      const isExposed = typeof shown === "symbol";
      return isExposed ? shown : key;
    });
  }

  // What a cleanup reads is what the effect had, which Svelte's source knows
  private followed() {
    const value = this.svelte.get(this.target);
    return isGivenProps(value) ? value : this.given;
  }

  // What asks which props there are runs again once a version of the parent
  // passes others. A spread that adds keys is no more tracked than in a build.
  private followShape() {
    if (this.isTracked()) {
      this.shape ??= this.svelte.source(this.shapeVersion);
      this.svelte.get(this.shape);
    }
  }

  isGiven(key: PropertyKey) {
    this.followShape();
    return this.actualKey(key) in this.current && this.linked?.has(key) !== false;
  }

  descriptorOf(key: PropertyKey) {
    this.followShape();
    return Object.getOwnPropertyDescriptor(this.current, this.actualKey(key));
  }

  follower() {
    this.links ??= createPropLinks({
      svelte: this.svelte,
      placeRows: this.placeRows,
      keys: () => {
        this.followShape();
        return Object.getOwnPropertyNames(this.current);
      },
      isEmptied: key => this.removedSnippets?.has(key) !== true,
      linkOnly: ({ keys, link }) => {
        this.linked = keys;
        try {
          link();
        } finally {
          this.linked = undefined;
        }
      }
    });
    return this.links.follower satisfies LinkFollower;
  }

  private valueOf(key: PropertyKey) {
    const { given, symbols } = this.followed();
    return valueIn({
      props: given,
      key: symbols.get(key) ?? key
    });
  }

  private readerOf(key: PropertyKey) {
    const known = this.readers.get(key);
    if (known !== undefined) {
      return known;
    }

    const reader = makeReader({
      svelte: this.svelte,
      compute: () => this.valueOf(key)
    });
    this.readers.set(key, reader);
    return reader;
  }

  read(key: PropertyKey) {
    this.isSlotted ||= key === SLOTS_KEY;
    const isAbsent = !this.readers.has(key) && !(this.actualKey(key) in this.current);
    if (isAbsent) {
      // One source for all of these: a component reads many props it is not given
      this.followShape();
      return undefined;
    }

    return this.isTracked() ? this.svelte.get(this.readerOf(key).derived) : this.valueOf(key);
  }

  write({ key, value }: { readonly key: PropertyKey; readonly value: unknown }) {
    Object.assign(this.current, { [this.actualKey(key)]: value });
  }

  canTake(next: object) {
    return !this.isSlotted && (this.links?.madeBy() ?? []).every(key => key in this.current === key in next);
  }

  isBound(key: PropertyKey) {
    return this.descriptorOf(key)?.set !== undefined;
  }

  repoint(next: object) {
    const { svelte } = this;
    const removed = Object.getOwnPropertyNames(this.current).filter(key => !(key in next) && typeof svelte.untrack(() => this.valueOf(key)) === "function");
    this.removedSnippets = removed.length > 0 ? new Set([...this.removedSnippets ?? [], ...removed]) : this.removedSnippets;
    for (const key of Object.getOwnPropertyNames(next)) {
      this.removedSnippets?.delete(key);
    }

    const isRenamed = shapeOf(this.current) !== shapeOf(next);
    if (isRenamed) {
      this.links?.changing(Object.getOwnPropertyNames(this.current));
    }

    const shown = svelte.untrack(() => this.exposedKeys()).filter(isSymbol);
    const actual = keysOf(next).filter(isSymbol);
    this.given = {
      given: next,
      symbols: shown.length === 0 ? NO_SYMBOLS : new Map(shown.map((key, i) => [key, actual[i] ?? key]))
    };
    for (const reader of this.readers.values()) {
      reader.isRepointed = true;
    }

    svelte.untrack(() => {
      svelte.setNow(this.target, this.given);

      if (isRenamed) {
        this.shapeVersion += 1;
      }

      const { shape } = this;
      const isFollowed = isRenamed && shape !== undefined;
      if (isFollowed) {
        svelte.setNow(shape, this.shapeVersion);
      }
    });
  }
}

const NO_SYMBOLS: ReadonlyMap<PropertyKey, PropertyKey> = new Map();

const PROPS_HANDLER: ProxyHandler<LiveInstance> = {
  get: (live, key) => key === FOLLOWER ? live.follower() : live.read(key),
  has: (live, key) => live.isGiven(key),
  ownKeys: live => live.exposedKeys(),
  set(live, key, value) {
    live.write({
      key,
      value
    });
    return true;
  },
  getOwnPropertyDescriptor(live, key) {
    const actual = live.descriptorOf(key);
    if (actual === undefined) {
      return undefined;
    }

    const descriptor: PropertyDescriptor = {
      enumerable: actual.enumerable === true,
      configurable: true,
      get: () => live.read(key)
    };
    if (actual.set !== undefined) {
      descriptor.set = value => {
        live.descriptorOf(key)?.set?.(value);
      };
    }

    return descriptor;
  }
};

interface LivePropsOptions {
  readonly svelte: SvelteInternals;
  readonly props: object;
  readonly placeRows: () => RowPlacer;
}

/**
 * The live props of a component that is about to be made.
 *
 * @param options - The Svelte runtime, the props the parent passes, and how the rows of a list are mounted.
 */
export function createLiveProps(options: LivePropsOptions) {
  const live: LiveProps = new LiveInstance(options);
  return live;
}
