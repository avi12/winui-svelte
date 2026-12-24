import { ElementEnvironment } from "./environment.ts";
import { provideEnvironment } from "#src/css/runtime/runtime.js";
import type { PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { presentedWindow } from "#src/window/media/presented-window.js";
import { systemMediaStore } from "#src/window/media/media-store.js";

/**
 * Gives the runtime the `@media` terms beyond the window's size
 * (preferences, display, input), answered from Windows' settings. It adds no
 * property: a sheet with such a query imports it.
 */
export function environmentGroups() {
  provideEnvironment(input => new ElementEnvironment({
    ...input,
    store: systemMediaStore(),
    windowOf: presentedWindow
  }));
  return [] satisfies PropertyGroup[];
}
