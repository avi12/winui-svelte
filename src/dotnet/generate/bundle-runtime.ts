import { cp, mkdir, readdir } from "node:fs/promises";
import path from "node:path";

const FRAMEWORK_NAME = "Microsoft.NETCore.App";
const SHARED_FOLDER = "shared";
const HOST_FOLDER = path.join("host", "fxr");
const RELEASE_VERSION = /^(\d+)\.(\d+)\.(\d+)$/u;
const DEFAULT_MAJOR = 10;

/** What bundling the .NET runtime needs. */
export interface BundleDotnetRuntimeOptions {
  /** The folder to write: the app's own `dotnet` folder, which `loadDotnet`'s `runtimeFolder` names. */
  readonly outputFolder: string;
  /** The .NET install to copy from; `%DOTNET_ROOT%`, else `%ProgramFiles%\dotnet`. */
  readonly sourceRoot?: string;
  /** The major version `node-api-dotnet` runs on; `10`. */
  readonly major?: number;
}

function defaultSourceRoot() {
  const fromEnvironment = process.env["DOTNET_ROOT"];
  if (fromEnvironment !== undefined) {
    return fromEnvironment;
  }

  return path.join(process.env["ProgramFiles"] ?? "C:/Program Files", "dotnet");
}

function versionParts({ name, major }: {
  readonly name: string;
  readonly major: number;
}) {
  const match = RELEASE_VERSION.exec(name);
  const isOfMajor = match?.[1] === String(major);
  if (!isOfMajor) {
    return undefined;
  }

  return match.slice(1).map(Number);
}

async function newestVersion({ folder, major }: {
  readonly folder: string;
  readonly major: number;
}) {
  const names = await readdir(folder).catch(() => []);
  const versions = names
    .map(name => ({
      name,
      parts: versionParts({
        name,
        major
      })
    }))
    .filter(version => version.parts !== undefined)
    .sort((left, right) => {
      const difference = (left.parts ?? []).findIndex((part, i) => part !== right.parts?.[i]);
      return difference < 0 ? 0 : (left.parts?.[difference] ?? 0) - (right.parts?.[difference] ?? 0);
    });
  return versions.at(-1)?.name;
}

/**
 * Copies the newest installed .NET runtime of one major version (its host
 * resolver and `Microsoft.NETCore.App`, about 80 MB) into the app's folder, so
 * the app runs without .NET installed. Pass the result to `loadDotnet` as
 * `runtimeFolder`; `packageApp` packs it with the rest of the folder. Run it at
 * build time, on the machine that has .NET.
 *
 * @param options - The folder to write and, optionally, the install to copy.
 * @returns The folder written and the runtime version copied.
 */
export async function bundleDotnetRuntime({ outputFolder, sourceRoot = defaultSourceRoot(), major = DEFAULT_MAJOR }: BundleDotnetRuntimeOptions) {
  const frameworkFolder = path.join(sourceRoot, SHARED_FOLDER, FRAMEWORK_NAME);
  const hostFolder = path.join(sourceRoot, HOST_FOLDER);
  const [version, hostVersion] = await Promise.all([
    newestVersion({
      folder: frameworkFolder,
      major
    }),
    newestVersion({
      folder: hostFolder,
      major
    })
  ]);
  if (version === undefined || hostVersion === undefined) {
    throw new Error(`No .NET ${major} runtime under ${sourceRoot}`);
  }

  await mkdir(outputFolder, { recursive: true });
  await Promise.all([
    cp(path.join(frameworkFolder, version), path.join(outputFolder, SHARED_FOLDER, FRAMEWORK_NAME, version), { recursive: true }),
    cp(path.join(hostFolder, hostVersion), path.join(outputFolder, HOST_FOLDER, hostVersion), { recursive: true })
  ]);
  return {
    runtimeFolder: path.resolve(outputFolder),
    version
  };
}
