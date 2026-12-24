import { provideContainerStates } from "./container-states.ts";
import { scrollStates } from "./scrolling.ts";
import type { SnapHost } from "./scrolling.ts";
import { isStyled, publishStyles, watchStyles } from "./style-values.ts";
import type { PropertyGroup } from "#src/css/translate/engine/property-kit.js";

/**
 * Gives the runtime the answers to `scroll-state()` (beyond `stuck`) and
 * `style()`. It adds no property: a sheet whose `@container` rules ask, or that
 * sets a custom property they read, imports it.
 */
export function containerStateGroups(host: SnapHost) {
  provideContainerStates({
    ...scrollStates(host),
    isStyled,
    publishStyles,
    watchStyles
  });
  return [] satisfies PropertyGroup[];
}
