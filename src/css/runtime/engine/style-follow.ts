import { followers } from "./sheet-registry.ts";
import { classStyle } from "./element-style.ts";

// The follower of each Style prop, by the object that holds it: setting the prop again replaces it.
const followed = new WeakMap<object, Map<string, StyleFollower>>();

// One Style prop built from class names. It holds its object weakly, so a control
// that is gone stops being followed.
class StyleFollower {
  private readonly holder: WeakRef<object>;
  private readonly property: string;
  private readonly elementType: string;
  private readonly classNames: string;
  private key: string | null;

  constructor({ holder, property, elementType, classNames, key }: {
    holder: object;
    property: string;
    elementType: string;
    classNames: string;
    key: string | null;
  }) {
    this.holder = new WeakRef(holder);
    this.property = property;
    this.elementType = elementType;
    this.classNames = classNames;
    this.key = key;
  }

  refresh() {
    const holder = this.holder.deref();
    if (holder === undefined) {
      followers.delete(this);
      return;
    }

    const built = classStyle({
      elementType: this.elementType,
      classNames: this.classNames
    });
    const key = built?.key ?? null;
    const isUnchanged = key === this.key;
    if (isUnchanged) {
      return;
    }

    this.key = key;
    Object.assign(holder, { [this.property]: built?.style ?? null });
  }
}

/**
 * The Style the rules of these classes make for the element a Style prop
 * styles, as `styleOfClasses` builds it; and while the object holds the prop,
 * a stylesheet that changes those rules (a hot swap) puts the Style they make
 * now on it.
 *
 * @throws {Error} When a rule sets something only an element can hold.
 */
export function followStyleClasses({ holder, property, elementType, classNames }: {
  holder: object;
  property: string;
  elementType: string;
  classNames: string;
}) {
  const built = classStyle({
    elementType,
    classNames
  });
  const byProperty = followed.get(holder) ?? new Map<string, StyleFollower>();
  followed.set(holder, byProperty);
  const previous = byProperty.get(property);
  if (previous !== undefined) {
    followers.delete(previous);
  }

  const follower = new StyleFollower({
    holder,
    property,
    elementType,
    classNames,
    key: built?.key ?? null
  });
  byProperty.set(property, follower);
  followers.add(follower);
  return built?.style ?? null;
}
