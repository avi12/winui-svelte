import { activationManifest } from "./manifest.ts";
import { removeSignature, winappAt } from "#src/vite/msix/winapp.js";
import { SELF_CONTAINED_RUNTIME_LIBRARY, WindowsAppSdkVersion } from "#src/runtime-files.js";
import { execFile } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { copyFile, cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

// Puts the Windows App SDK beside a built app: the files of the runtime's
// framework package, and a copy of Node whose manifest declares their classes.
// Only a copy can carry it: Windows reads the declarations from the executable.

const DEFAULT_EXECUTABLE_NAME = "app.exe";
const RUNTIME_PACKAGE = "microsoft.windowsappsdk.runtime";
const APPX_MANIFEST = "AppxManifest.xml";
// What describes the package rather than being part of the runtime.
const PACKAGE_METADATA = new Set([APPX_MANIFEST, "AppxBlockMap.xml", "AppxSignature.p7x", "[Content_Types].xml", "AppxMetadata", "MSIX"]);
const run = promisify(execFile);

/** How `buildApp` makes an app that carries its own Windows App SDK. */
export interface SelfContainedOptions {
  /** The name of the copy of `node.exe` written into the output; `app.exe` by default. */
  executableName?: string;
  /**
   * The runtime's framework package (`Microsoft.WindowsAppRuntime.2.msix`);
   * by default the newest of the built-against release in the NuGet cache,
   * where `winapp restore` puts it.
   */
  runtimePackage?: string;
  /** winapp.exe; the installed `@microsoft/winappcli`'s by default. */
  winappExecutable?: string;
}

function cachedRuntimePackage() {
  const cache = process.env["NUGET_PACKAGES"] ?? path.join(homedir(), ".nuget", "packages");
  const folder = path.join(cache, RUNTIME_PACKAGE);
  const release = `${WindowsAppSdkVersion.MAJOR}.${WindowsAppSdkVersion.MINOR}.`;
  const versions = existsSync(folder) ? readdirSync(folder).filter(version => version.startsWith(release)) : [];
  const newest = versions.toSorted((first, second) => first.localeCompare(second, "en", { numeric: true })).at(-1);
  const isMissing = newest === undefined;
  if (isMissing) {
    throw new Error(`no ${RUNTIME_PACKAGE} ${release}x in ${folder}: run \`winapp restore\`, or pass selfContained.runtimePackage`);
  }

  return path.join(folder, newest, "tools", "MSIX", `win10-${process.arch}`, `Microsoft.WindowsAppRuntime.${WindowsAppSdkVersion.MAJOR}.msix`);
}

async function copyRuntime({ unpacked, outDirectory }: {
  unpacked: string;
  outDirectory: string;
}) {
  const entries = readdirSync(unpacked).filter(entry => !PACKAGE_METADATA.has(entry));
  const isIncomplete = !entries.includes(SELF_CONTAINED_RUNTIME_LIBRARY);
  if (isIncomplete) {
    throw new Error(`the runtime package holds no ${SELF_CONTAINED_RUNTIME_LIBRARY}`);
  }

  await Promise.all(entries.map(entry => cp(path.join(unpacked, entry), path.join(outDirectory, entry), { recursive: true })));
}

/**
 * Writes the runtime and the executable that declares it into a built app.
 *
 * @param options - The output folder and `buildApp`'s `selfContained`; the
 *   `node.exe` to copy (this process's by default) and an application manifest
 *   to merge into the copy's.
 * @returns The executable's path.
 */
export async function writeSelfContainedRuntime({ outDirectory, executableName = DEFAULT_EXECUTABLE_NAME, runtimePackage = cachedRuntimePackage(), winappExecutable, nodeExecutable = process.execPath, manifest: applicationManifest }: SelfContainedOptions & {
  outDirectory: string;
  nodeExecutable?: string;
  manifest?: string | undefined;
}) {
  const folder = path.resolve(outDirectory);
  const executable = path.join(folder, executableName);
  const winapp = winappAt({ executable: winappExecutable });
  const unpacked = await mkdtemp(path.join(tmpdir(), "winui-svelte-runtime-"));
  try {
    // Windows' own tar reads a package (a zip); one earlier on PATH may not.
    const tar = path.join(process.env["SystemRoot"] ?? "C:\\Windows", "System32", "tar.exe");
    await run(tar, ["-xf", path.resolve(runtimePackage), "-C", unpacked], { windowsHide: true });
    await copyRuntime({
      unpacked,
      outDirectory: folder
    });
    const manifest = path.join(unpacked, "activation.manifest");
    await writeFile(manifest, activationManifest(await readFile(path.join(unpacked, APPX_MANIFEST), "utf8")));
    await copyFile(nodeExecutable, executable);
    await removeSignature({
      winapp,
      file: executable
    });
    const resource = `${executable};#1`;
    const merged = applicationManifest === undefined ? [] : [applicationManifest];
    await winapp({
      commandArguments: ["tool", "mt", "-nologo", "-manifest", manifest, ...merged, `-inputresource:${resource}`, `-outputresource:${resource}`]
    });
  } finally {
    await rm(unpacked, {
      recursive: true,
      force: true
    });
  }

  return executable;
}
