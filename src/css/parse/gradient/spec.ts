import { GradientSpecKind } from "./shared.ts";
import { z } from "zod";

// A gradient whose stops are in px, kept until the element's size is known: the
// parser makes it, the write of the CSS runtime carries it as JSON, and
// resolve.ts turns it into a brush's terms.

const STOP = z.object({
  color: z.string(),
  /** px when `isPixels`, else a fraction of the gradient; null where CSS spreads it */
  position: z.number().nullable(),
  isPixels: z.boolean()
});

const POINT = z.object({
  x: z.number(),
  y: z.number()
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
    center: POINT,
    isCircle: z.boolean(),
    size: z.string(),
    radii: POINT.nullable(),
    stops: z.array(STOP),
    isRepeating: z.boolean()
  })
]);

const CONIC_SPEC = z.object({
  /** Turns past the top */
  from: z.number(),
  center: POINT,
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
