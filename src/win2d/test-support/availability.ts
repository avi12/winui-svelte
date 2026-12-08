import { existsSync } from "node:fs";
import path from "node:path";

const ROOT = path.join(import.meta.dirname, "..", "..", "..");
const NATIVE_LIBRARY = path.join(ROOT, ".winapp", "bin", process.arch, "Microsoft.Graphics.Canvas.dll");
const BINDINGS = path.join(ROOT, "dist", "bindings", "microsoft", "graphics", "canvas", "CanvasDevice.js");

/** Whether the Win2D library was restored and the bindings were built. */
export const IS_AVAILABLE = existsSync(NATIVE_LIBRARY) && existsSync(BINDINGS);
