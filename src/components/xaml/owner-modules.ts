import type { FlagsInput } from "#src/components/convert.js";
import type { AttachedModules } from "#src/components/generated/attached/owners.js";

/** The members of a WinRT enum by name. */
export type EnumTable = Record<string, number>;

/** Whether a value is an enum table. */
export function isEnumTable(table: object | undefined): table is EnumTable {
  return table !== undefined && Object.values(table).every(member => typeof member === "number");
}

/** Whether a value can name a member of an enum. */
export function isEnumInput(value: unknown): value is FlagsInput<EnumTable> {
  return typeof value === "string" || typeof value === "number" || Array.isArray(value);
}

/** Whether a value can be called. */
export function isCallable(value: unknown): value is (...args: unknown[]) => unknown {
  return typeof value === "function";
}

/** Whether a name is a key of the object. */
export function isKeyOf<Target extends object>(target: Target, key: PropertyKey): key is keyof Target {
  return key in target;
}

const loadedOwners: Partial<AttachedModules> = {};

let stubOwners: Partial<Record<keyof AttachedModules, object>> | null = null;

function isOwnerModule<Name extends keyof AttachedModules>(_value: object): _value is AttachedModules[Name] {
  return true;
}

/** The loaded class that owns an attached property. */
export function ownerNamed<Name extends keyof AttachedModules>(name: Name) {
  const stub = stubOwners?.[name];
  const isStubbed = stub !== undefined && isOwnerModule<Name>(stub);
  return isStubbed ? stub : loadedOwners[name];
}

/**
 * Writes every attached property through these modules instead of the loaded
 * ones, until the returned function is called: a headless audit records them
 * where a window would hand them to WinUI.
 *
 * @param modules - A module for each owner a component may name (one missing keeps its loaded module).
 * @returns The function that puts the loaded modules back.
 */
export function stubAttachedOwners(modules: Partial<Record<keyof AttachedModules, object>>) {
  const previous = stubOwners;
  stubOwners = modules;
  return () => {
    stubOwners = previous;
  };
}

/**
 * Records the module an attached owner's properties are written through.
 *
 * @param options - The owner's name (`Canvas`) and its module.
 */
export function rememberOwner<Name extends keyof AttachedModules>({ name, module }: {
  name: Name;
  module: AttachedModules[Name];
}) {
  loadedOwners[name] = module;
}
