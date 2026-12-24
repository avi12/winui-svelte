import type { StyledElementInput } from "#src/css/runtime/engine/runtime-types.js";
import { ElementStyle } from "#src/css/runtime/engine/element-style.js";

export { environmentOf, provideEnvironment, provideHas, provideLayerOrder, provideQueries, provideStates, provideVisualStates, type StateElement, type VisualStates } from "#src/css/runtime/engine/providers.js";
export { type CssNative, type StyledElement } from "#src/css/runtime/engine/runtime-types.js";
export { describeRules, lowerOptions } from "#src/css/runtime/engine/style-build.js";
export { extraGroups } from "#src/css/runtime/engine/style-cache.js";
export { installCssRuntime, registerPropertyGroups, registerStyleSheet, styleSheetIds, unregisterStyleSheet, versionedId } from "#src/css/runtime/engine/sheet-registry.js";
export { styleOfClasses } from "#src/css/runtime/engine/class-style.js";

/** One per element the renderer creates that is given class, style or style:. */
export function styledElement(input: StyledElementInput) {
  return new ElementStyle(input);
}
