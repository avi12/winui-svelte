import type { ElementQueries } from "#src/css/runtime/queries/queries.js";
import type { RankedRule } from "#src/css/translate/engine/cascade.js";
import type { WriteSeam } from "#src/css/translate/engine/property-kit.js";
import type { ElementEnvironment } from "#src/css/runtime/queries/environment.js";
import type { ElementHas, elementHasOf } from "#src/css/runtime/queries/has.js";
import type { StateSupport } from "./state-support.ts";
import type { PseudoState, Rule, StyleSheetData } from "#src/css/translate/types.js";

export let createQueries: ((input: ConstructorParameters<typeof ElementQueries>[0]) => ElementQueries) | null = null;

/**
 * Gives the runtime the media, container and starting-style queries. The
 * `queries` property group calls it, so a window whose sheets use none carries
 * none of it.
 */
export function provideQueries(factory: NonNullable<typeof createQueries>) {
  createQueries = factory;
}

/** The element whose rules the visual states of a templated control are given each time they are matched. */
export interface StateElement {
  readonly control: object;
  readonly elementType: string;
  /** Whether a rule's `@media` and `@container` conditions hold now; null when the sheets have none. */
  readonly queries: ElementQueries | null | undefined;
  /** Whether the element is in the states a rule asks for. */
  isInStates(rule: Pick<Rule, "state" | "moreStates" | "notStates">): boolean;
}

/**
 * What the runtime does to drive the visual states of a templated control:
 * takes the rules it draws out of the ones the Style is built from, and
 * returns the rest (null when it drives nothing of this element).
 */
export interface VisualStates {
  /** The rules that match the element, state rules included; returns the rest. */

  drive(element: StateElement, rules: RankedRule[], seam: WriteSeam): RankedRule[] | null;
}

export let visualStates: VisualStates | null = null;

/**
 * Gives the runtime the visual states of a templated control. The
 * `visual-states` subpath calls it, so a window whose sheets have no
 * `:hover` or `:active` rule that sets a brush carries none of it.
 */
export function provideVisualStates(provided: VisualStates) {
  visualStates = provided;
}

type EnvironmentInput = Omit<ConstructorParameters<typeof ElementEnvironment>[0], "store" | "windowOf">;

export let createHas: ((input: Parameters<typeof elementHasOf>[0]) => ElementHas | null) | null = null;

/**
 * Gives the runtime the `:has()` that asks for a state. The `has` subpath calls
 * it, so a window whose sheets have none carries none of it.
 */
export function provideHas(factory: NonNullable<typeof createHas>) {
  createHas = factory;
}

export let extraStateSupport: ((input: {
  state: PseudoState;
  control: object;
}) => StateSupport | null) | null = null;

/**
 * Gives the runtime the states beyond the pointer's and the focus's
 * (`:read-only`, `:open`, `:playing`). The `states` subpath calls it, so a
 * window whose sheets ask none carries none of it.
 */
export function provideStates(support: NonNullable<typeof extraStateSupport>) {
  extraStateSupport = support;
}

export let layeredRules: ((sheets: readonly StyleSheetData[]) => readonly (readonly Rule[])[]) | null = null;

/**
 * Gives the runtime the one order of the cascade layers of every sheet. The
 * `layers` subpath calls it, so a window whose sheets have none carries none of
 * it.
 */
export function provideLayerOrder(order: NonNullable<typeof layeredRules>) {
  layeredRules = order;
}

let createEnvironment: ((input: EnvironmentInput) => ElementEnvironment) | null = null;

/**
 * Gives the runtime the `@media` terms beyond the window's size. The
 * `environment` property group calls it, so a window whose sheets ask none
 * carries none of it.
 */
export function provideEnvironment(factory: NonNullable<typeof createEnvironment>) {
  createEnvironment = factory;
}

/** Makes the environment of one element, once the sheets that need it have been loaded; null before. */
export function environmentOf(input: EnvironmentInput) {
  return createEnvironment?.(input) ?? null;
}
