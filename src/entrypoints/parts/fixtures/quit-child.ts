import { definePart } from "#src/entrypoints/parts/define-part.js";
import { runParts } from "#src/entrypoints/parts/run-parts.js";
import { appendFileSync } from "node:fs";

// A real background process with three parts; what each `stop` is told is
// written to a file, which is how the test sees it after the process is gone
const KEEP_ALIVE_MILLISECONDS = 1000;

function recorded({ name, outputFile, uses }: {
  readonly name: string;
  readonly outputFile: string;
  readonly uses?: readonly string[];
}) {
  return definePart({
    name,
    start: () => name,
    stop(_value, { reason }) {
      appendFileSync(outputFile, `${name}:${reason}\n`);
    },
    ...uses !== undefined && {
      uses
    }
  });
}

/** Starts the parts; the test runs this in a process of its own. */
export async function main({ outputFile, isDev }: {
  readonly outputFile: string;
  readonly isDev: boolean;
}) {
  globalThis.__WINUI_DEV__ = isDev;
  const parts = [
    recorded({
      name: "storage",
      outputFile
    }),
    recorded({
      name: "tray",
      outputFile,
      uses: ["storage"]
    }),
    recorded({
      name: "timer",
      outputFile,
      uses: ["storage"]
    })
  ];
  await runParts({
    name: "child",
    parts: () => parts,
    report: () => undefined
  });
  setInterval(() => undefined, KEEP_ALIVE_MILLISECONDS);
  process.on("message", () => process.emit("SIGTERM", "SIGTERM"));
  process.send?.("ready");
}
