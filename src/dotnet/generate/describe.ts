import { dotnetDescriptionSchema } from "#src/dotnet/host/contract.js";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const DESCRIBE_COMMAND = "describe";
const MAXIMUM_OUTPUT_BYTES = 67_108_864;

/** What describing a .NET control library needs. */
export interface DescribeAssemblyOptions {
  /** The path of the host's `.dll`, whose `describe` command prints the library as JSON. */
  hostPath: string;
  /** The path of the control library. */
  assemblyPath: string;
  /** The program that runs the host; `dotnet` unless given. */
  command?: string;
}

/**
 * Describes a library's controls in a child process, so that the CLR never loads into Node.
 *
 * @param options - The host and the library.
 * @returns The validated description.
 */
export async function describeAssembly({ hostPath, assemblyPath, command = "dotnet" }: DescribeAssemblyOptions) {
  const { stdout } = await promisify(execFile)(command, [hostPath, DESCRIBE_COMMAND, assemblyPath], {
    maxBuffer: MAXIMUM_OUTPUT_BYTES,
    windowsHide: true
  });
  return dotnetDescriptionSchema.parse(JSON.parse(stdout));
}
