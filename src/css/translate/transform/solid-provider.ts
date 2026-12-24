import type { GroupInput, PropertyGroup } from "#src/css/translate/engine/property-kit.js";

// Transforms that need more than a two-dimensional function list with sizes
// written out (3D functions, percentages, `perspective`) are lowered by a module
// of their own (transform/solid), which a sheet imports when it has one. This is
// how the two meet: the module says what it takes, and the plain groups leave it.

/** What the module says of an element's transforms. */
export interface SolidTransforms {
  /** Whether it lowers them, all of them. */
  takes(input: GroupInput): boolean;
  /** Whether they are placed on the element's composition visual, where WinUI refuses its own transitions of them. */
  isOnVisual(input: GroupInput): boolean;
  /** Whether `transform` is set on the element's Translation, beside which a RenderTransform may be animated. */
  isPlacedByMove(input: GroupInput): boolean;
  /** Whether they take a property WinUI refuses beside a RenderTransform. */
  refusesRenderTransform(input: GroupInput): boolean;
}

let provided: SolidTransforms | null = null;

/** Gives the plain transform groups the module that lowers 3D transforms. */
export function provideSolidTransforms(transforms: SolidTransforms) {
  provided = transforms;
}

/** Whether the transforms of an element are placed on its composition visual. */
export function isOnVisual(input: GroupInput) {
  return provided?.isOnVisual(input) === true;
}

/** Whether the element's `transform` is a move that stays on its Translation. */
export function isPlacedByMove(input: GroupInput) {
  return provided?.isPlacedByMove(input) === true;
}

/** Whether the 3D transforms of an element leave no room for an animated RenderTransform. */
export function refusesRenderTransform(input: GroupInput) {
  return provided?.refusesRenderTransform(input) === true;
}

/** A plain transform group that steps back where the 3D module takes the element. */
export function unlessSolid(group: PropertyGroup) {
  return {
    ...group,
    lower: input => provided?.takes(input) === true ? [] : group.lower(input)
  } satisfies PropertyGroup;
}
