// The one boundary to the native callback pool (callback-native, a Node-API addon).
import type * as CallbackNative from "#callback-native";
import { createRequire } from "node:module";

/**
 * The addon, loaded on first use. Required rather than imported: the dev
 * server inlines the package's own modules, and a CommonJS one cannot be.
 */
export function callbackNative() {
  const native: typeof CallbackNative = createRequire(import.meta.url)("#callback-native");
  return native;
}
