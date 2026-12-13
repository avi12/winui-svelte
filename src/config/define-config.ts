import type { BuildAppOptions } from "#src/vite/build.js";
import type { PackageAppOptions } from "#src/vite/msix/options.js";
import type { InlineConfig } from "vite";
import { z } from "zod";

/** What the app is called and who ships it; every field defaults to the same field of `package.json`. */
export interface ManifestConfig {
  readonly id?: string;
  readonly name?: string;
  readonly version?: string;
  readonly publisher?: string;
  readonly description?: string;
  readonly logo?: string;
}

/** The window's first look. */
export interface WindowConfig {
  readonly title?: string;
  readonly width?: number;
  readonly height?: number;
}

/** Where the app goes to the Microsoft Store. */
export interface SubmitConfig {
  readonly store?: "microsoft";
  readonly productId?: string;
}

/** What `winui.config.ts` exports through `defineConfig`. */
export interface WinuiConfig {
  readonly manifest?: ManifestConfig;
  readonly window?: WindowConfig;
  /** What `buildApp` takes, except `root`; `entries` adds files to those the `entrypoints/` folder names (a name given here wins). */
  readonly build?: Omit<BuildAppOptions, "root" | "outDirectory" | "config"> & { readonly outDirectory?: string };
  /** What `packageApp` takes, except what `manifest` supplies. */
  readonly package?: Partial<PackageAppOptions>;
  readonly submit?: SubmitConfig;
  /** Vite settings merged over the plugin's own. */
  readonly vite?: InlineConfig;
  /** Reserved for lifecycle hooks; not read yet. */
  readonly hooks?: Readonly<Record<string, never>>;
}

const KEYS = z.strictObject({
  manifest: z.object({}).loose().optional(),
  window: z.object({}).loose().optional(),
  build: z.object({}).loose().optional(),
  package: z.object({}).loose().optional(),
  submit: z.object({}).loose().optional(),
  vite: z.object({}).loose().optional(),
  hooks: z.object({}).strict().optional()
});

/**
 * Declares an app's settings in `winui.config.ts`, the one file the CLI reads.
 *
 * @example
 * export default defineConfig({ manifest: { name: "Any STT" }, window: { width: 480 } });
 * @param config - The settings; an unknown top-level key is an error.
 * @returns The same settings, typed.
 * @throws {Error} When a top-level key is not one of the groups.
 */
export function defineConfig(config: WinuiConfig) {
  KEYS.parse(config);
  return config;
}
