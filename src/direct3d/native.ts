// The one boundary to the native Direct3D surface (direct3d-native, a Node-API addon).
import type * as Direct3dNative from "#direct3d-native";
import { createRequire } from "node:module";

/**
 * The addon, loaded on first use. Required rather than imported: the dev
 * server inlines the package's own modules, and a CommonJS one cannot be.
 */
export function direct3dNative() {
  const addon: typeof Direct3dNative = createRequire(import.meta.url)("#direct3d-native");
  return addon;
}
