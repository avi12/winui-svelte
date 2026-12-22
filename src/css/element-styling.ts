import { installStyling } from "#src/renderer/host/core/attributes.js";
import { styledElement } from "#src/css/runtime/runtime.js";
import { followStyleClasses } from "#src/css/runtime/engine/style-follow.js";
import { installStyleClasses } from "#src/components/convert/style-classes.js";

/**
 * Turns on CSS for elements: classes, inline styles and the component sheets that match them. The compiler imports
 * and calls it in every component or module that writes a `class`, a `style` or a `<style>` block, so an app that
 * styles nothing does not carry the CSS parser; the call is idempotent.
 *
 * @example
 * enableElementStyling();
 */
export function enableElementStyling() {
  installStyling(styledElement);
  installStyleClasses(followStyleClasses);
}
