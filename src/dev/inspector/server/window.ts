import { createInspection } from "./registry.ts";
import { InspectKind, requestSchema } from "#src/dev/inspector/schema.js";
import { visualTreeHost } from "#src/accessibility/audit/visual-tree-host.js";
import { renderer } from "#src/renderer/host/host.js";
import type { MessagePort } from "node:worker_threads";
import { z } from "zod";

const envelopeSchema = z.object({
  ticket: z.number(),
  request: requestSchema
});

/**
 * The window's side of the inspector: follows the elements made from this call
 * on, and answers what arrives on the port. Call it before the app mounts.
 */
export function serveInspection(port: MessagePort) {
  const inspection = createInspection({
    renderer,
    describe(element) {
      const { control } = element.native;
      if (control === null) {
        return null;
      }

      try {
        return visualTreeHost.describe(control);
      } catch {
        // Not a visual element (a Run, a collection): it has no layout to tell.
        return null;
      }
    }
  });
  port.on("message", message => {
    const envelope = envelopeSchema.safeParse(message);
    if (!envelope.success) {
      return;
    }

    const { ticket, request } = envelope.data;
    try {
      port.postMessage({
        ticket,
        response: inspection.answer(request)
      });
    } catch (error) {
      port.postMessage({
        ticket,
        response: {
          kind: InspectKind.ERROR,
          message: String(error)
        }
      });
    }
  });
}
