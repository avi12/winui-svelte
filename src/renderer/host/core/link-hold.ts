import type { WinuiElement } from "./host-types.ts";
import { syncParent } from "./sync.ts";
import { read } from "#src/renderer/host/values/reflect.js";

// A generated component links its control (writes its props, subscribes to
// its events) in an attachment, and Svelte runs attachments only once the
// element is in the tree. Placed in its parent's control first, the control
// would be in the window before its props: WinUI applies its template as soon
// as anything lays the window out (showing it, a layout animation measuring),
// and a property written after that plays the visual state's transition, so a
// switch on from the start fades in from the "off" colours. The element says
// so with LINK_ATTRIBUTE, and its parent leaves it out until it is linked.

/**
 * Keeps an element's control out of its parent until `releaseLinked`; takes
 * it out if it is in already (an element in its parent's own template is
 * placed when the template is made, before its attributes are set).
 *
 * @param element - The element of a generated component.
 */
export function holdUntilLinked(element: WinuiElement) {
  element.native.isAwaitingLink = true;
  syncParent(element);
}

function isAwaitingLink(node: object): node is WinuiElement {
  return read(read(node, "native"), "isAwaitingLink") === true;
}

/**
 * Places an element held by `holdUntilLinked` in its parent, now that its
 * control is linked. Does nothing for any other node.
 *
 * @param node - The element an attachment ran on.
 */
export function releaseLinked(node: object) {
  if (!isAwaitingLink(node)) {
    return;
  }

  node.native.isAwaitingLink = false;
  syncParent(node);
}
