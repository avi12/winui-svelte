import type { ContainerNative } from "./containers.ts";
import type { MediaCondition, StyleTest } from "#src/css/parse/conditions/media.js";

/** What answers the `scroll-state()` and `style()` of `@container` rules beyond `stuck`. */
export interface ContainerStates {
  /** Whether what the condition asks of the container's scrolling holds now. */
  isScrolled(input: {
    container: object;
    scroll: NonNullable<MediaCondition["scroll"]>;
    native: ContainerNative;
  }): boolean;
  /** Calls `handler` when a scroll answer about the container may have changed; returns what stops it. */
  watchScroll(input: {
    container: object;
    native: ContainerNative;
    handler: () => void;
  }): () => void;
  /** Whether the custom property holds the test for what `control` is in; `container` names whose, empty for any. */
  isStyled(input: {
    control: object;
    container: string;
    test: StyleTest;
    native: ContainerNative;
  }): boolean | null;
  /** Calls `handler` when one of the custom properties changes anywhere; returns what stops it. */
  watchStyles(input: {
    names: ReadonlySet<string>;
    handler: () => void;
  }): () => void;
  /** Says which custom properties `control` has now, for the queries of what it holds. */
  publishStyles(input: {
    control: object;
    values: ReadonlyMap<string, string>;
  }): void;
}

export let containerStates: ContainerStates | null = null;

/**
 * Gives the runtime the scroll and style states of containers. The
 * `container-states` subpath calls it, so a window whose sheets ask none
 * carries none of it.
 */
export function provideContainerStates(states: ContainerStates) {
  containerStates = states;
}
