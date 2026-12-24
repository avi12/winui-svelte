import { isBun } from "#src/runtime/runtime-engine.js";
import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

/** Where what each engine lacks is kept, as the engine itself answered. */
export const ENGINES_FILE = path.join(import.meta.dirname, "engines.json");

const engineSchema = z.object({
  /** How the page names it: `Node.js 24`, `Bun 1.4`. */
  name: z.string(),
  version: z.string(),
  missing: z.array(z.string())
});

/** One engine, and what it answered. */
export type Engine = z.infer<typeof engineSchema>;

/** The engines asked so far, in the order the page shows them. */
export function recordedEngines() {
  return z.array(engineSchema).parse(JSON.parse(readFileSync(ENGINES_FILE, "utf8")));
}

/** The running engine's name, which stays the same while no version changes what JavaScript it has. */
export function runningEngine() {
  const { bun = "", node } = process.versions;
  const [major = "", minor = ""] = (isBun() ? bun : node).split(".");
  return isBun() ? {
    name: `Bun ${major}.${minor}`,
    version: bun
  } : {
    name: `Node.js ${major}`,
    version: node
  };
}
