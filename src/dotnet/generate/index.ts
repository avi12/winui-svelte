import { describeAssembly } from "./describe.ts";
import type { DescribeAssemblyOptions } from "./describe.ts";
import { emitComponents } from "./emit.ts";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export { bundleDotnetRuntime } from "./bundle-runtime.ts";
export type { BundleDotnetRuntimeOptions } from "./bundle-runtime.ts";

/** What generating a library's components needs. */
export interface GenerateDotnetComponentsOptions extends DescribeAssemblyOptions {
  /** The app's folder the components are written into. */
  outputFolder: string;
  /** The path the app loads the library from; the library's absolute path unless given. */
  libraryPath?: string;
}

/**
 * Generates typed Svelte components for the controls of a .NET library.
 *
 * @param options - The host, the library and the folder to write to.
 * @returns The paths of the written files.
 */
export async function generateDotnetComponents({
  outputFolder,
  libraryPath,
  ...describeOptions
}: GenerateDotnetComponentsOptions) {
  const description = await describeAssembly(describeOptions);
  const files = emitComponents({
    description,
    libraryPath: libraryPath ?? path.resolve(describeOptions.assemblyPath)
  });
  await mkdir(outputFolder, { recursive: true });
  return Promise.all(
    files.map(async ({ name, content }) => {
      const file = path.join(outputFolder, name);
      await writeFile(file, content);
      return file;
    })
  );
}
