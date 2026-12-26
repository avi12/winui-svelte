/**
 * The packages a running thread never swaps. Svelte's live effects, signals
 * and batches have the shape of the version that made them, and another
 * version's code, or the same one with other edits, throws on them, even
 * between two patch releases: the window then stops updating for good. So
 * their modules keep the code they first ran until the app starts again.
 * The projection (`@microsoft/dynwinrt`) is held for another reason: every
 * live control holds a value of the native module loaded first, and the
 * bindings accept only instances of their own copy's class.
 */
export const HELD_PACKAGE_NAMES = ["svelte", "esm-env", "@microsoft/dynwinrt"] as const;

/** Whether the package of this name is held. */
export function isHeldName(name: string) {
  return HELD_PACKAGE_NAMES.some(held => held === name);
}

/** A package that goes on in the version the run began with, though an install replaced it. */
export interface HeldPackage {
  readonly name: string;
  readonly running: string;
  readonly installed: string;
}

/** The one line that names both versions of a held package. */
export function heldLine({ name, running, installed }: HeldPackage) {
  return `${name} ${running} goes on running, though ${name} ${installed} is served now: it cannot change in a running thread, so it waits for the app's next start`;
}
