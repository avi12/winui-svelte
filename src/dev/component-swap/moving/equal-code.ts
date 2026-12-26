import type { SvelteInternals } from "#src/dev/component-swap/internals.js";
import { COMPONENT_CODE } from "#src/dev/component-swap/slot.js";
import type { ComponentCode } from "#src/dev/component-swap/slot.js";

function isComponentCode(value: unknown): value is ComponentCode {
  return typeof value === "object" && value !== null && "imports" in value;
}

function codeOf(component: unknown) {
  const code: unknown = typeof component === "function" ? Object.getOwnPropertyDescriptor(component, Symbol.for(COMPONENT_CODE))?.value : undefined;
  return isComponentCode(code) ? code : undefined;
}

/**
 * Whether a component that evaluated again is the one on screen: the same
 * code, with the same things imported. A component it imports is the same one
 * in each of its versions, as those update what is on screen themselves.
 *
 * @param options - The Svelte runtime, and the two versions.
 */
export function isSameComponent({ svelte, shown, next }: {
  readonly svelte: SvelteInternals;
  readonly shown: unknown;
  readonly next: unknown;
}) {
  const before = codeOf(shown);
  const after = codeOf(next);
  const isSameCode = before !== undefined && before.code === after?.code;
  if (!isSameCode) {
    return false;
  }

  const imported = before.imports();
  const importedNow = after.imports();
  return imported.length === importedNow.length && imported.every((value, i) => {
    const valueNow = importedNow[i];
    const version = svelte.versionsOf(value);
    return value === valueNow || version !== undefined && version === svelte.versionsOf(valueNow);
  });
}
