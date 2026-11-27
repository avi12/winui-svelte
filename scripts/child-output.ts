import type { ChildProcessWithoutNullStreams } from "node:child_process";

// Holds what a child writes to either stream, in the order it arrives; the
// returned function reads all of it so far.
export function holdOutput(child: ChildProcessWithoutNullStreams) {
  const chunks: Buffer[] = [];
  child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
  child.stderr.on("data", (chunk: Buffer) => chunks.push(chunk));
  return () => Buffer.concat(chunks);
}
