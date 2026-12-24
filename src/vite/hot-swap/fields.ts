import { quoted } from "./emit.ts";
import type { ESTree } from "vite";

/**
 * Fields a class gains in a swap, for the objects made before it. A field is
 * set as an object is made, so an older object has none of the new ones, and a
 * swapped method that reads one would find nothing. Each class therefore says
 * how its fields begin, and an older prototype gives a field its first value
 * when it is asked for it.
 */
const FIELDS = "winui-svelte:hot-swap:fields";

type FirstValues = Readonly<Record<PropertyKey, () => unknown>>;

// The key as an object literal takes it, or null for one that is worked out as the class is made.
function keyOf({ key, computed }: ESTree.PropertyDefinition) {
  const isName = key.type === "Identifier";
  if (isName) {
    return computed ? `[${key.name}]` : key.name;
  }

  const isText = key.type === "Literal" && typeof key.value === "string";
  return isText ? quoted(key.value) : null;
}

/**
 * The method that says how a class's fields begin, to go first in its body;
 * empty for a class with none.
 */
export function fieldsMethod({ members, text }: {
  members: ESTree.ClassBody["body"];
  /** The source of a node. */
  text: (node: ESTree.Expression) => string;
}) {
  const fields = members.flatMap(member => {
    const isField = member.type === "PropertyDefinition" && !member.static && member.value !== null;
    const key = isField ? keyOf(member) : null;
    return isField && member.value !== null && key !== null ? [`${key}: () => (${text(member.value)})`] : [];
  });
  return fields.length === 0 ? "" : ` [Symbol.for(${quoted(FIELDS)})]() { return { ${fields.join(", ")} }; }`;
}

function isFirstValues(value: unknown): value is FirstValues {
  return typeof value === "object" && value !== null;
}

function firstValuesOf({ prototype, instance }: {
  prototype: object;
  instance: object;
}) {
  const method: unknown = Reflect.get(prototype, Symbol.for(FIELDS));
  const values: unknown = typeof method === "function" ? Reflect.apply(method, instance, []) : null;
  return isFirstValues(values) ? values : null;
}

// Gives the object a field of its own, as its class would have
function setField({ instance, key, value }: {
  instance: object;
  key: PropertyKey;
  value: unknown;
}) {
  Reflect.defineProperty(instance, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true
  });
}

/** Lets the objects of an older prototype begin the fields of the newest class as they are first read. */
export function lendFields({ prototype, next }: {
  prototype: object;
  next: object;
}) {
  const fields = Object.hasOwn(next, Symbol.for(FIELDS)) ? firstValuesOf({
    prototype: next,
    instance: prototype
  }) : null;
  for (const key of Reflect.ownKeys(fields ?? {})) {
    Reflect.defineProperty(prototype, key, {
      configurable: true,
      get(this: object) {
        const value = firstValuesOf({
          prototype: next,
          instance: this
        })?.[key]?.();
        setField({
          instance: this,
          key,
          value
        });
        return value;
      },
      set(this: object, value: unknown) {
        setField({
          instance: this,
          key,
          value
        });
      }
    });
  }
}
