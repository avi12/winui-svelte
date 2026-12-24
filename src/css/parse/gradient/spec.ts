import { GradientSpecKind } from "./shared.ts";
import { LENGTH, PLACE } from "#src/css/parse/paint/clip/clip-length.js";
import { z } from "zod";

// A gradient with a px stop, center or radius, kept until the element's size is known: the
// parser makes it, the write of the CSS runtime carries it as JSON, and
// resolve.ts turns it into a brush's terms.

const STOP = z.object({
  color: z.string(),
  /** Along the gradient, whose length a percentage is of; null where CSS spreads it */
  position: LENGTH.nullable()
});

const SIZED_SPEC = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(GradientSpecKind.LINEAR),
    // Where the gradient line points; a corner's angle depends on the element's shape.
    direction: z.discriminatedUnion("type", [
      z.object({
        type: z.literal("angle"),
        across: z.number(),
        down: z.number()
      }),
      z.object({
        type: z.literal("corner"),
        x: z.number(),
        y: z.number()
      })
    ]),
    stops: z.array(STOP),
    isRepeating: z.boolean()
  }),
  z.object({
    kind: z.literal(GradientSpecKind.RADIAL),
    center: PLACE,
    isCircle: z.boolean(),
    size: z.string(),
    /** Across and down; null where the size keyword gives them */
    radii: PLACE.nullable(),
    stops: z.array(STOP),
    isRepeating: z.boolean()
  })
]);

/** A conic gradient, which is drawn on the element. */
export const CONIC_SPEC = z.object({
  /** Turns past the top */
  from: z.number(),
  center: PLACE,
  stops: z.array(
           z.object({
    color: z.string(),
    /** A share of the turn */
    offset: z.number()
  })
         ),
  isRepeating: z.boolean()
});

/** A conic gradient, which is drawn on the element. */
export type ConicSpec = z.infer<typeof CONIC_SPEC>;

/** A color stop before it is placed along its gradient. */
export type SizedStop = z.infer<typeof STOP>;

/** A gradient that needs the element's size. */
export type SizedSpec = z.infer<typeof SIZED_SPEC>;

/** The spec a write of the CSS runtime carries, from its JSON. */
export function readSizedSpec(json: string) {
  return SIZED_SPEC.parse(JSON.parse(json));
}

/** The conic spec a write of the CSS runtime carries, from its JSON. */
export function readConicSpec(json: string) {
  return CONIC_SPEC.parse(JSON.parse(json));
}
