import { DataPackageOperation } from "#winui/windows/application-model/data-transfer/DataPackageOperation";

/** What a drop did, as the web names it: the cursor shows the matching icon. */
export const DropEffect = {
  none: "none",
  copy: "copy",
  move: "move",
  link: "link"
} as const;

/** One of `DropEffect`'s values. */
export type DropEffect = (typeof DropEffect)[keyof typeof DropEffect];

/** What the source of a drag lets the target do. */
export const EffectAllowed = {
  none: "none",
  copy: "copy",
  copyLink: "copyLink",
  copyMove: "copyMove",
  link: "link",
  linkMove: "linkMove",
  move: "move",
  all: "all",
  uninitialized: "uninitialized"
} as const;

/** One of `EffectAllowed`'s values. */
export type EffectAllowed = (typeof EffectAllowed)[keyof typeof EffectAllowed];

/**
 * A drop effect as a property takes it: one of `DropEffect`'s values, which an
 * editor suggests, or any other string, which counts as `none`.
 */
export type DropEffectName = DropEffect | (string & Record<never, never>);

/**
 * An `effectAllowed` as a property takes it: one of `EffectAllowed`'s values,
 * which an editor suggests, or any other string, which counts as `uninitialized`.
 */
export type EffectAllowedName = EffectAllowed | (string & Record<never, never>);

const OPERATIONS = {
  [DropEffect.none]: DataPackageOperation.None,
  [DropEffect.copy]: DataPackageOperation.Copy,
  [DropEffect.move]: DataPackageOperation.Move,
  [DropEffect.link]: DataPackageOperation.Link
} as const satisfies Record<DropEffect, number>;

const ALL_OPERATIONS = DataPackageOperation.Copy | DataPackageOperation.Move | DataPackageOperation.Link;

const ALLOWED = {
  [EffectAllowed.none]: DataPackageOperation.None,
  [EffectAllowed.copy]: DataPackageOperation.Copy,
  [EffectAllowed.copyLink]: DataPackageOperation.Copy | DataPackageOperation.Link,
  [EffectAllowed.copyMove]: DataPackageOperation.Copy | DataPackageOperation.Move,
  [EffectAllowed.link]: DataPackageOperation.Link,
  [EffectAllowed.linkMove]: DataPackageOperation.Link | DataPackageOperation.Move,
  [EffectAllowed.move]: DataPackageOperation.Move,
  [EffectAllowed.all]: ALL_OPERATIONS,
  [EffectAllowed.uninitialized]: ALL_OPERATIONS
} as const satisfies Record<EffectAllowed, number>;

// The effect a drop gets when the page does not choose: copy, then move, then link.
const PREFERENCE = [DropEffect.copy, DropEffect.move, DropEffect.link] as const;

/**
 * The WinUI operation flags an effect stands for.
 *
 * @param effect - The drop effect.
 * @returns The `DataPackageOperation` value.
 */
export function operationOf(effect: DropEffectName) {
  return isDropEffect(effect) ? OPERATIONS[effect] : DataPackageOperation.None;
}

function isDropEffect(value: string): value is DropEffect {
  return Object.values<string>(DropEffect).includes(value);
}

function isEffectAllowed(value: string): value is EffectAllowed {
  return Object.values<string>(EffectAllowed).includes(value);
}

/**
 * The operations a source allows, as the flags WinUI takes.
 *
 * @param effectAllowed - What the source allows.
 * @returns The `DataPackageOperation` flags.
 */
export function allowedOperationsOf(effectAllowed: EffectAllowedName) {
  return isEffectAllowed(effectAllowed) ? ALLOWED[effectAllowed] : ALL_OPERATIONS;
}

/**
 * The operation a drag's package asks for (`DataPackage.RequestedOperation`):
 * the preferred one the source allows, or none when it allows everything. A
 * WinUI drag offers Explorer every operation whatever `AllowedOperations` says,
 * and Explorer, told nothing, moves a folder dragged within one drive (the
 * source is gone) and labels the drag "Move"; the request is what it honours.
 *
 * @param effectAllowed - What the source allows.
 * @returns The `DataPackageOperation` to request.
 */
export function requestedOperationOf(effectAllowed: EffectAllowedName) {
  const allowed = allowedOperationsOf(effectAllowed);
  const isAnything = allowed === ALL_OPERATIONS;
  return isAnything ? DataPackageOperation.None : operationOf(effectOf(allowed));
}

/**
 * The effect WinUI's operation flags stand for: the preferred one among them.
 *
 * @param operation - The `DataPackageOperation` flags.
 * @returns The effect, `none` when no operation is set.
 */
export function effectOf(operation: number) {
  return PREFERENCE.find(effect => (operation & OPERATIONS[effect]) !== 0) ?? DropEffect.none;
}

/**
 * The operation a drop gets: the effect the target chose, or, when the source
 * does not allow it (a folder from Explorer's address bar allows fewer than a
 * file does), the preferred one the source does allow. A target that chose
 * `none` refuses the drag whatever the source allows.
 *
 * @param options - The effect the target chose and the `DataPackageOperation` flags the source allows.
 * @returns The `DataPackageOperation` flags to answer with.
 */
export function grantedOperationOf({ effect, allowed }: {
  effect: DropEffectName;
  allowed: number;
}) {
  const requested = operationOf(effect);
  const isRefusing = requested === DataPackageOperation.None;
  const isAllowed = (requested & allowed) !== 0;
  const isGranted = isRefusing || isAllowed;
  if (isGranted) {
    return requested;
  }

  return operationOf(effectOf(allowed));
}

/**
 * The `effectAllowed` a set of WinUI operation flags is.
 *
 * @param operations - The `DataPackageOperation` flags a source allows.
 * @returns The matching name, `none` when no operation is set.
 */
export function effectAllowedOf(operations: number) {
  const names = Object.values(EffectAllowed).filter(name => name !== EffectAllowed.uninitialized);
  return names.find(name => ALLOWED[name] === (operations & ALL_OPERATIONS)) ?? EffectAllowed.none;
}
