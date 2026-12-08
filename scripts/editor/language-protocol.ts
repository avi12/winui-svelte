import { jsonSchema } from "#src/messaging/json.js";
import { z } from "zod";

const positionSchema = z.object({
  line: z.number(),
  character: z.number()
});

const diagnosticSchema = z.object({
  range: z.object({
    start: positionSchema
  }),
  message: z.string(),
  code: z.union([z.number(), z.string()]).optional(),
  source: z.string().optional()
});

export type Diagnostic = z.infer<typeof diagnosticSchema>;

export const inlayHintSchema = z.object({
  position: positionSchema,
  label: z.union([z.string(), z.array(z.object({ value: z.string() }))])
});

export type InlayHint = z.infer<typeof inlayHintSchema>;

const completionItemSchema = z.object({ label: z.string() });

// A completion answer: a list, or the items of a CompletionList.
export const completionSchema = z.union([
  z.array(completionItemSchema),
  z.object({ items: z.array(completionItemSchema) })
]).nullable();

// A hover answer: the text of its contents, which are a string, a marked
// string or a list of them, or a markup content.
const markedSchema = z.union([z.string(), z.object({ value: z.string() })]);

export const hoverSchema = z.object({
  contents: z.union([markedSchema, z.array(markedSchema)])
}).nullable();

export const messageSchema = z.object({
  id: z.number().optional(),
  method: z.string().optional(),
  params: jsonSchema.optional(),
  result: jsonSchema.optional()
});

export type Message = z.infer<typeof messageSchema>;

export const publishedSchema = z.object({
  uri: z.string(),
  diagnostics: z.array(diagnosticSchema)
});

export const configurationRequestSchema = z.object({
  items: z.array(z.object({ section: z.string().optional() }))
});
