import type { ContainerNative } from "./containers.ts";
import { HasMarker } from "#src/css/parse/selectors/has-markers.js";
import { PseudoState } from "#src/css/translate/types.js";
import { identityOf } from "#src/winrt/native-identity.js";
import type { NativeValue } from "#src/winrt/native-value.js";

// The window's half of a `:has()` that asks for a state: a marked descendant
// reports its state to the marked ancestors, which then carry the rule's class.

const SOURCE_PATTERN = new RegExp(`^${HasMarker.SOURCE}(.+)-(\\d+)$`, "u");
const elements = new Map<unknown, ElementHas>();

function isObject(value: NativeValue): value is object {
  return typeof value === "object" && value !== null;
}

function sourcesOf(classes: ReadonlySet<string>) {
  return [...classes].flatMap(name => {
    const [, written, number] = SOURCE_PATTERN.exec(name) ?? [];
    const state = Object.values(PseudoState).find(value => value === written);
    return state === undefined || number === undefined ? [] : [{
      state,
      number
    }];
  });
}

/** What one element with `:has()` markers does: listens, reports and is reported to. */
export class ElementHas {
  private classes: ReadonlySet<string> = new Set();
  private states: ReadonlySet<PseudoState> = new Set();
  // As an owner: the descendants in the state, by selector number.
  private readonly active = new Map<string, Set<ElementHas>>();
  // As a source: the owners told so, by selector number.
  private readonly told = new Map<string, ElementHas[]>();
  private unwatch: (() => void) | null = null;
  private readonly control: object;
  private readonly native: ContainerNative;
  private readonly refresh: () => void;

  constructor({ control, native, refresh }: {
    control: object;
    native: ContainerNative;
    refresh: () => void;
  }) {
    this.control = control;
    this.native = native;
    this.refresh = refresh;
    elements.set(identityOf(control), this);
  }

  /** The element's own classes and the rules' classes its descendants have turned on. */
  classesWith(classes: ReadonlySet<string>) {
    this.classes = classes;
    return new Set([...classes, ...[...this.active.keys()].map(number => `${HasMarker.ON}${number}`)]);
  }

  /** The states its markers ask it to listen for. */
  wanted() {
    return sourcesOf(this.classes).map(({ state }) => state);
  }

  /** Tells the owners above which of the marked states the element is in. */
  publish(states: ReadonlySet<PseudoState>) {
    this.states = states;
    const sources = sourcesOf(this.classes);
    // A control may be styled before it is in its parent.
    const hasSources = sources.length > 0;
    if (hasSources) {
      this.unwatch ??= this.native.subscribe(this.control, "Loaded", () => {
        this.publish(this.states);
      });
    }

    for (const { state, number } of sources) {
      const owners = states.has(state) ? this.ownersOf(number) : [];
      const previous = this.told.get(number) ?? [];
      this.told.set(number, owners);
      for (const owner of previous.filter(known => !owners.includes(known))) {
        owner.hear({
          number,
          source: this,
          isActive: false
        });
      }

      for (const owner of owners) {
        owner.hear({
          number,
          source: this,
          isActive: true
        });
      }
    }
  }

  /** Stops listening and takes back what it told its owners. */
  dispose() {
    this.unwatch?.();
    elements.delete(identityOf(this.control));
    for (const [number, owners] of this.told) {
      for (const owner of owners) {
        owner.hear({
          number,
          source: this,
          isActive: false
        });
      }
    }

    this.told.clear();
    this.active.clear();
  }

  private ownersOf(number: string) {
    const owners: ElementHas[] = [];
    let ancestor = this.native.read({
      control: this.control,
      property: "parent"
    });
    while (isObject(ancestor)) {
      const known = elements.get(identityOf(ancestor));
      const isOwner = known?.classes.has(`${HasMarker.OWNER}${number}`) === true;
      if (known !== undefined && isOwner) {
        owners.push(known);
      }

      ancestor = this.native.read({
        control: ancestor,
        property: "parent"
      });
    }

    return owners;
  }

  private hear({ number, source, isActive }: {
    number: string;
    source: ElementHas;
    isActive: boolean;
  }) {
    const sources = this.active.get(number) ?? new Set<ElementHas>();
    const isAlreadyOn = sources.size > 0;
    if (isActive) {
      sources.add(source);
    } else {
      sources.delete(source);
    }

    const hasSources = sources.size > 0;
    if (hasSources) {
      this.active.set(number, sources);
    } else {
      this.active.delete(number);
    }

    const isChanged = hasSources !== isAlreadyOn;
    if (isChanged) {
      this.refresh();
    }
  }
}

/**
 * The `:has()` of an element, or null while none of its classes is a marker.
 *
 * @param options - The element's control, classes, native boundary and restyle.
 * @returns What takes part for the element.
 */
export function elementHasOf({ classes, ...element }: ConstructorParameters<typeof ElementHas>[0] & {
  classes: ReadonlySet<string>;
}) {
  const isMarked = [...classes].some(name => name.startsWith(HasMarker.ANY));
  return isMarked ? new ElementHas(element) : null;
}
