import { rm } from "node:fs/promises";
import { setTimeout as pause } from "node:timers/promises";

const ATTEMPTS = 20;
const RETRY_MILLISECONDS = 250;

// A browser process may hold its profile's files for a moment after it ends.
// Bun ignores `maxRetries`, so the retries are made here.
export async function removeFolder(folder: string) {
  for (let attempt = 1; attempt < ATTEMPTS; attempt += 1) {
    try {
      await rm(folder, {
        force: true,
        recursive: true
      });
      return;
    } catch {
      await pause(RETRY_MILLISECONDS);
    }
  }

  await rm(folder, {
    force: true,
    recursive: true
  });
}
