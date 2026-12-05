// Reads which winmds `winapp restore` restored.

import { WINAPP_LOCK } from "#scripts/winapp-paths.ts";
import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

const lockSchema = z.object({
  packages: z.array(z.object({ winmds: z.array(z.string()) }))
});

export function winmdsOfLock() {
  const lock = lockSchema.parse(JSON.parse(readFileSync(WINAPP_LOCK, "utf8")));
  return lock.packages.flatMap(entry => entry.winmds);
}

export function winmdNamed({ winmds, name }: {
  winmds: string[];
  name: string;
}) {
  const found = winmds.find(winmd => path.basename(winmd).toLowerCase() === name.toLowerCase());
  const isFound = found !== undefined;
  if (!isFound) {
    throw new Error(`${WINAPP_LOCK} must name ${name}: run winapp restore`);
  }

  return found;
}
