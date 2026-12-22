import { signatureStatus } from "./native.ts";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const HEXADECIMAL = 16;
const OLDEST_MAJOR = 24;
// The first release that builds the executable itself (`--build-sea`).
const BUILD_SEA_MAJOR = 25;
const BUILD_SEA_MINOR = 5;
const versionPattern = /^v(\d+)\.(\d+)\./u;

const run = promisify(execFile);

/** Runs a `node.exe`, with no console window. */
export async function runNode({ nodeExecutable, commandArguments }: {
  readonly nodeExecutable: string;
  readonly commandArguments: string[];
}) {
  const { stdout } = await run(nodeExecutable, commandArguments, { windowsHide: true });
  return stdout;
}

/**
 * What a version of Node can do for a single executable.
 *
 * @param version - What `node --version` prints.
 * @returns `canBuildExecutable`: whether it has `--build-sea`.
 * @throws {Error} For a Node older than the package supports, or another program.
 */
export function nodeAbilities(version: string) {
  const [, major, minor] = versionPattern.exec(version)?.map(Number) ?? [];
  const isSupported = major !== undefined && minor !== undefined && major >= OLDEST_MAJOR;
  if (!isSupported) {
    throw new Error(`executable.nodeExecutable is not Node ${OLDEST_MAJOR} or later: its version is ${version.trim()}`);
  }

  return {
    canBuildExecutable: major > BUILD_SEA_MAJOR || (major === BUILD_SEA_MAJOR && minor >= BUILD_SEA_MINOR)
  };
}

/**
 * Checks a `node.exe` before anything runs or copies it.
 *
 * @param nodeExecutable - Its full path.
 * @returns What it can do (`nodeAbilities`).
 * @throws {Error} When its Authenticode signature is missing or broken, or its version is too old.
 */
export async function checkNodeExecutable(nodeExecutable: string) {
  const status = signatureStatus(nodeExecutable);
  const isSigned = status === 0;
  if (!isSigned) {
    const code = (status >>> 0).toString(HEXADECIMAL).toUpperCase();
    throw new Error(`${nodeExecutable} has no valid Authenticode signature (0x${code}): download node.exe from nodejs.org again`);
  }

  return nodeAbilities(
           await runNode({
    nodeExecutable,
    commandArguments: ["--version"]
  })
         );
}
