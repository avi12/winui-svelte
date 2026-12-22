import { ResourceType } from "./native.ts";
import type { Resource } from "./native.ts";

// The first id of a program's manifest (CREATEPROCESS_MANIFEST_RESOURCE_ID).
const APPLICATION_MANIFEST = 1n;
// The language the linker gives node.exe's own manifest (en-US), so that the app's takes its place.
const MANIFEST_LANGUAGE = 1033;
const WINDOWS_10 = "{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}";

/**
 * The resource that makes a manifest the executable's own, in the place of Node's.
 *
 * @param data - The manifest's bytes.
 * @returns The resource.
 * @throws {Error} When the manifest does not declare Windows 10: Windows then
 *   reports an older version to the process, and Node refuses to start.
 */
export function manifestResource(data: Buffer) {
  const isWindows10Declared = data.toString("utf8").toLowerCase().includes(WINDOWS_10);
  if (!isWindows10Declared) {
    throw new Error(`executable.manifest takes the place of Node's own, so its compatibility section must hold <supportedOS Id="${WINDOWS_10}"/>: without it Node refuses to start`);
  }

  return {
    type: ResourceType.MANIFEST,
    name: APPLICATION_MANIFEST,
    language: MANIFEST_LANGUAGE,
    data
  } satisfies Resource;
}
