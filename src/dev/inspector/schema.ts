import { z } from "zod";

/** The questions the inspector answers. */
export const InspectKind = {
  TREE: "tree",
  ELEMENT: "element",
  SET: "set",
  ERROR: "error"
} as const;

const sourceSchema = z.strictObject({
  file: z.string(),
  line: z.number(),
  column: z.number()
});

const summaryShape = {
  id: z.number().int().positive(),
  type: z.string(),
  name: z.string(),
  automationName: z.string(),
  controlType: z.string(),
  source: sourceSchema.nullable()
};

const summarySchema = z.strictObject(summaryShape);

/** One element of the tree and what is under it. */
export interface InspectEntry extends z.infer<typeof summarySchema> {
  children: InspectEntry[];
}

const entrySchema: z.ZodType<InspectEntry> = z.strictObject({
  ...summaryShape,
  children: z.lazy(() => z.array(entrySchema))
});

const detailsSchema = z.strictObject({
  ...summaryShape,
  props: z.record(z.string(), z.json()),
  size: z.strictObject({
    width: z.number(),
    height: z.number()
  }).nullable()
});

export const requestSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal(InspectKind.TREE)
  }),
  z.strictObject({
    kind: z.literal(InspectKind.ELEMENT),
    id: z.number().int().positive()
  }),
  z.strictObject({
    kind: z.literal(InspectKind.SET),
    id: z.number().int().positive(),
    name: z.string().min(1),
    value: z.union([z.string(), z.number(), z.boolean()])
  })
]);

export const responseSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal(InspectKind.TREE),
    roots: z.array(entrySchema)
  }),
  z.strictObject({
    kind: z.literal(InspectKind.ELEMENT),
    element: detailsSchema
  }),
  z.strictObject({
    kind: z.literal(InspectKind.ERROR),
    message: z.string()
  })
]);

/** A question for a running app: its element tree, one element by the id the tree gave it, or a prop to set on it. */
export type InspectRequest = z.infer<typeof requestSchema>;

/** The answer to an `InspectRequest`. */
export type InspectResponse = z.infer<typeof responseSchema>;

/** One element's current props and layout size. */
export type InspectDetails = z.infer<typeof detailsSchema>;
