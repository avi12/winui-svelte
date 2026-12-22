import { appendFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

// What the spike saw, one JSON line each, in one file: the app that is running
// and the process Windows starts for the key's link both write to it, the
// window shows it, and the script that started the spike reads the verdict.

const SETTINGS_FILE = "spike.json";

/** Which of the spike's windows a message was for. */
export const SpikeWindow = {
  HIDDEN: "the hidden window",
  VISIBLE: "this window"
} as const;

/** One of the spike's windows. */
export type SpikeWindow = (typeof SpikeWindow)[keyof typeof SpikeWindow];

const windowSchema = z.enum(SpikeWindow);

/** How a message reached a window. */
export const Route = {
  POSTED: "posted",
  SENT: "sent"
} as const;

const entrySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("started"),
    pid: z.number(),
    windows: z.string(),
    appId: z.string()
  }),
  z.object({
    kind: z.literal("note"),
    text: z.string()
  }),
  // The app the person chose for the key, each time it changes
  z.object({
    kind: z.literal("choice"),
    isSpike: z.boolean(),
    appId: z.string()
  }),
  // The message the window asked Windows for
  z.object({
    kind: z.literal("key"),
    route: z.enum(Route),
    window: windowSchema,
    parameter: z.number(),
    isInSendMessage: z.boolean()
  }),
  // Any other message, once for each number
  z.object({
    kind: z.literal("other"),
    route: z.enum(Route),
    window: windowSchema,
    id: z.number()
  }),
  // The link Windows opened instead, which starts a process
  z.object({
    kind: z.literal("link"),
    link: z.string()
  })
]);

/** One thing the spike saw. */
export type SpikeEntry = z.infer<typeof entrySchema>;

const lineSchema = z.object({
  time: z.string(),
  entry: entrySchema
});

/** An entry and when it was written. */
export type SpikeLine = z.infer<typeof lineSchema>;

const settingsSchema = z.object({
  logFile: z.string(),
  previousAppId: z.string(),
  isRehearsal: z.boolean()
});

/** What the script tells the app, which Windows starts with no arguments. */
export type SpikeSettings = z.infer<typeof settingsSchema>;

/** The file beside the executable that holds the settings. */
export function settingsFileIn(folder: string) {
  return path.join(folder, SETTINGS_FILE);
}

/** The settings of the running app. */
export function readSettings() {
  return settingsSchema.parse(JSON.parse(readFileSync(settingsFileIn(path.dirname(process.execPath)), "utf8")));
}

/** Adds an entry to the log. */
export function writeEntry({ logFile, entry }: {
  readonly logFile: string;
  readonly entry: SpikeEntry;
}) {
  const line: SpikeLine = {
    time: new Date().toISOString(),
    entry
  };
  appendFileSync(logFile, `${JSON.stringify(line)}\n`);
}

/** Every line of the log so far. */
export function readLines(logFile: string) {
  if (!existsSync(logFile)) {
    return [];
  }

  return readFileSync(logFile, "utf8").split("\n").filter(Boolean).map(line => lineSchema.parse(JSON.parse(line)));
}
