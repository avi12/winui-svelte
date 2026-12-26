import { read } from "./values/reflect.ts";

/**
 * The native control of an element of the tree.
 *
 * @param node - The tree's element.
 * @returns The control, or undefined for a `<host>` that holds none (yet).
 */
export function nativeControl(node: object) {
  return read(read(node, "native"), "control");
}
