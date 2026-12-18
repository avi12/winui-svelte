import { PageScriptOutcome } from "#src/dev/page-scripts/protocol.js";
import { z } from "zod";

/** What the extension sends back for a swap, checked on the host. */
export const extensionSwapResultSchema = z.object({
  modules: z.array(
             z.object({
    name: z.string(),
    outcome: z.enum(PageScriptOutcome),
    rebuilt: z.array(z.string()),
    error: z.string().exactOptional()
  })
           ),
  contentScripts: z.array(
                    z.object({
    file: z.string(),
    tabs: z.number()
  })
                  ),
  problems: z.array(z.string())
});
