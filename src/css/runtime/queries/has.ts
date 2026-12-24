import type { ContainerNative } from "./containers.ts";
import { conditionOf, elementOf, HasMarker } from "#src/css/parse/selectors/has-markers.js";
import type { MarkedAsk, MarkedCondition, MarkedElement, MarkedTest } from "#src/css/parse/selectors/has-markers.js";
import type { PseudoState } from "#src/css/translate/types.js";
import { identityOf } from "#src/winrt/native-identity.js";
import type { NativeValue } from "#src/winrt/native-value.js";

// The window's half of a selector that asks for another element's state
// (`.list:hover .item`, `.card:has(:checked)`): the build marked the elements,
// each joins the element that holds both, and one that changes tells the
// others there, which then carry the rule's class or drop it.

const SCOPE = "svelte-";
const elements = new Map<unknown, ElementHas>();

function isObject(value: NativeValue): value is object {
  return typeof value === "object" && value !== null;
}

// The build wrote the names, so each is a state it knows
function isState(name: string): name is PseudoState {
  return name !== "";
}

/** What one element with markers does: joins what holds it, tells what it is in, and hears the others. */
export class ElementHas {
  private classes: ReadonlySet<string> = new Set();
  private states: ReadonlySet<PseudoState> = new Set();
  private marks: readonly MarkedElement[] = [];
  private conditions: readonly MarkedCondition[] = [];
  // The rules' classes whose conditions hold now
  private active: ReadonlySet<string> = new Set();
  // The elements that hold this one, by number, and the ones this one holds
  private holders: ReadonlyMap<number, ElementHas> = new Map();
  private readonly members = new Set<ElementHas>();
  private told = "";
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

  /** The element's own classes and the rules' classes whose conditions hold. */
  classesWith(classes: ReadonlySet<string>) {
    this.classes = classes;
    this.marks = [...classes].flatMap(name => elementOf(name) ?? []);
    this.conditions = [...classes].flatMap(name => conditionOf(name) ?? []);
    this.join();
    this.active = this.holding();
    return new Set([...classes, ...this.active]);
  }

  /** The states its markers ask it to listen for. */
  wanted() {
    return this.marks.flatMap(({ states }) => states).filter(isState);
  }

  /** Tells the elements that ask about this one which states it is in and which classes it has. */
  publish(states: ReadonlySet<PseudoState>) {
    this.states = states;
    // A control may be styled before it is in its parent.
    this.unwatch ??= this.native.subscribe(this.control, "Loaded", () => {
      const isMoved = this.join();
      if (isMoved) {
        this.hear();
        this.tell();
      }
    });
    const facts = [...states, ...this.classes].join(" ");
    const isNews = facts !== this.told;
    if (isNews) {
      this.told = facts;
      this.tell();
    }
  }

  /** Stops listening and leaves the elements that hold it. */
  dispose() {
    this.unwatch?.();
    elements.delete(identityOf(this.control));
    const left = this.holders;
    this.leave();
    for (const holder of left.values()) {
      holder.tellMembers();
    }
  }

  private leave() {
    for (const holder of this.holders.values()) {
      holder.members.delete(this);
    }

    this.holders = new Map();
  }

  // Whether this is the element a number names, for an element of the same component.
  private isNumber({ number, asking }: {
    number: number;
    asking: ElementHas;
  }) {
    const isMarked = this.marks.some(mark => mark.number === number);
    const scopes = [...asking.classes].filter(name => name.startsWith(SCOPE));
    return isMarked && (scopes.length === 0 || scopes.some(name => this.classes.has(name)));
  }

  // Finds the nearest element of each number that holds this one; tells whether that changed.
  private join() {
    const wanted = new Set([
      ...this.marks.flatMap(({ within }) => within),
      ...this.conditions.flatMap(({ alternatives }) => alternatives.flat().map(({ within }) => within))
    ]);
    const found = new Map<number, ElementHas>();
    let holder: NativeValue = this.control;
    while (isObject(holder) && found.size < wanted.size) {
      const known = elements.get(identityOf(holder));
      for (const number of known === undefined ? [] : wanted) {
        const isNearest = !found.has(number) && known?.isNumber({
          number,
          asking: this
        }) === true;
        if (known !== undefined && isNearest) {
          found.set(number, known);
        }
      }

      holder = this.native.read({
        control: holder,
        property: "parent"
      });
    }

    const isSame = found.size === this.holders.size && [...found].every(([number, known]) => this.holders.get(number) === known);
    if (isSame) {
      return false;
    }

    this.leave();
    this.holders = found;
    for (const known of found.values()) {
      known.members.add(this);
    }

    return true;
  }

  private tell() {
    for (const holder of new Set(this.holders.values())) {
      holder.tellMembers();
    }
  }

  private tellMembers() {
    for (const member of this.members) {
      member.hear();
    }
  }

  private hear() {
    const holding = this.holding();
    const isSame = holding.size === this.active.size && [...holding].every(name => this.active.has(name));
    if (!isSame) {
      this.active = holding;
      this.refresh();
    }
  }

  private holding() {
    return new Set(
      this.conditions.filter(({ alternatives }) => alternatives.some(asks => asks.every(ask => this.isAnswered(ask)))).map(({ on }) => on)
    );
  }

  private isAnswered({ element, within, tests, isNone }: MarkedAsk) {
    const holder = this.holders.get(within);
    if (holder === undefined) {
      return false;
    }

    const isFound = [...holder.members].some(member => member.holders.get(within) === holder && member.isNumber({
      number: element,
      asking: this
    }) && tests.every(test => member.passes(test)));
    return isFound !== isNone;
  }

  private passes({ isClass, name, isNot }: MarkedTest) {
    const isTrue = isClass ? this.classes.has(name) : isState(name) && this.states.has(name);
    return isTrue !== isNot;
  }
}

/**
 * What takes part for an element in the selectors that ask for another
 * element's state, or null while none of its classes is a marker.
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
