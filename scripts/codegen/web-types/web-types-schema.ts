import { z } from "zod";

// WebStorm drops the whole web-types file, and every hover with it, when it
// does not follow its schema: the generator checks what it writes and the test
// reads it back through the same schema.

const typeReferenceSchema = z.union([z.string(), z.strictObject({
  module: z.string(),
  name: z.string()
})]);

export const webTypesSchema = z.object({
  contributions: z.object({
    html: z.object({
      elements: z.array(
        z.object({
          name: z.string(),
          description: z.string().optional(),
          "doc-url": z.string().optional(),
          extends: z.string().optional(),
          attributes: z.array(
            z.object({
              name: z.string(),
              description: z.string().optional(),
              "doc-url": z.string().optional(),
              value: z.strictObject({
                kind: z.literal("expression").optional(),
                type: z.union([typeReferenceSchema, z.array(typeReferenceSchema)])
              }).optional(),
              values: z.array(
                z.strictObject({
                  name: z.string(),
                  description: z.string().optional(),
                  "doc-url": z.string().optional()
                })
              ).optional()
            })
          )
        })
      )
    }),
    js: z.object({
      events: z.array(
        z.strictObject({
          name: z.string(),
          description: z.string(),
          "doc-url": z.string()
        })
      )
    }),
    css: z.object({
      properties: z.array(
        z.object({
          name: z.string(),
          description: z.string(),
          values: z.array(z.string()).optional()
        })
      )
    })
  })
});
