import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";

/** The folder of the current user's temp folder that lists the running inspectors. */
export const DISCOVERY_FOLDER = path.join(tmpdir(), "winui-svelte-inspector");

export const LOOPBACK = "127.0.0.1";
export const INSPECT_PATH = "/inspect";

export const discoverySchema = z.strictObject({
  pid: z.number(),
  root: z.string(),
  port: z.number(),
  token: z.string()
});

/** Where a running app's inspector listens, and the token of that run. */
export type InspectorAddress = z.infer<typeof discoverySchema>;
