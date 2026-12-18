/**
 * Members installed on a class's prototype at run time (an engine's
 * `animate`, a patched `addEventListener`) are state, not code: a swap of the
 * class must not lose them. A prototype's members as its class defined them
 * are recorded when the class is first seen; whatever differs from that record
 * when the next version arrives was installed, and is put on the new
 * prototype and back on the older ones.
 */
const CONSTRUCTOR_KEY = "constructor";

/** A prototype's own members, by key, as they are now. */
export type MemberRecord = ReadonlyMap<PropertyKey, PropertyDescriptor>;

function ownKeys(prototype: object) {
  return [...Object.getOwnPropertyNames(prototype), ...Object.getOwnPropertySymbols(prototype)].filter(key => key !== CONSTRUCTOR_KEY);
}

function isSameDescriptor({ recorded, current }: {
  recorded: PropertyDescriptor;
  current: PropertyDescriptor;
}) {
  return recorded.value === current.value && recorded.get === current.get && recorded.set === current.set &&
    recorded.writable === current.writable && recorded.enumerable === current.enumerable &&
    recorded.configurable === current.configurable;
}

/** The members `prototype` has now, to tell later what was installed on it. */
export function recordMembers(prototype: object | null) {
  const record = new Map<PropertyKey, PropertyDescriptor>();
  if (prototype === null) {
    return record;
  }

  for (const key of ownKeys(prototype)) {
    const descriptor = Object.getOwnPropertyDescriptor(prototype, key);
    if (descriptor !== undefined) {
      record.set(key, descriptor);
    }
  }

  return record;
}

/** The members of `prototype` that differ from `record`: installed since it was taken. */
export function installedMembers({ prototype, record }: {
  prototype: object | null;
  record: MemberRecord;
}) {
  const installed = new Map<PropertyKey, PropertyDescriptor>();
  if (prototype === null) {
    return installed;
  }

  for (const [key, current] of recordMembers(prototype)) {
    const recorded = record.get(key);
    const isInstalled = recorded === undefined || !isSameDescriptor({
      recorded,
      current
    });
    if (isInstalled) {
      installed.set(key, current);
    }
  }

  return installed;
}

/** Puts `installed` on each prototype, over what its class defines. */
export function reinstallMembers({ prototypes, installed }: {
  prototypes: readonly (object | null)[];
  installed: MemberRecord;
}) {
  for (const prototype of prototypes) {
    if (prototype === null) {
      continue;
    }

    for (const [key, descriptor] of installed) {
      const isFixed = Object.getOwnPropertyDescriptor(prototype, key)?.configurable === false;
      if (!isFixed) {
        Object.defineProperty(prototype, key, descriptor);
      }
    }
  }
}
