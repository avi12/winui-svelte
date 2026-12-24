import { lengthPixels } from "./clip/clip-length.ts";
import type { Place } from "./clip/clip-length.ts";

/** The `object-fit` keywords, each a way to size an image in its box. */
export const ObjectFit = {
  FILL: "fill",
  CONTAIN: "contain",
  COVER: "cover",
  NONE: "none",
  SCALE_DOWN: "scale-down"
} as const;

/** One of the `ObjectFit` values. */
export type ObjectFit = (typeof ObjectFit)[keyof typeof ObjectFit];

interface Size {
  readonly width: number;
  readonly height: number;
}

function scaleOf({ fit, box, natural }: {
  fit: ObjectFit;
  box: Size;
  natural: Size;
}) {
  const scales = [box.width / natural.width, box.height / natural.height];
  const contained = Math.min(...scales);
  const sizes = {
    [ObjectFit.FILL]: contained,
    [ObjectFit.CONTAIN]: contained,
    [ObjectFit.COVER]: Math.max(...scales),
    [ObjectFit.NONE]: 1,
    [ObjectFit.SCALE_DOWN]: Math.min(1, contained)
  } satisfies Record<ObjectFit, number>;
  return sizes[fit];
}

/** Where an image of its own size goes in a box, in px from the box's top left: it may reach out of the box. */
export function objectPlacement({ fit, position, box, natural }: {
  fit: ObjectFit;
  position: Place;
  box: Size;
  natural: Size;
}) {
  const scale = scaleOf({
    fit,
    box,
    natural
  });
  const isFilled = fit === ObjectFit.FILL;
  const size = isFilled ? box : {
    width: natural.width * scale,
    height: natural.height * scale
  };
  return {
    x: lengthPixels({
      length: position.x,
      reference: box.width - size.width
    }),
    y: lengthPixels({
      length: position.y,
      reference: box.height - size.height
    }),
    width: size.width,
    height: size.height
  };
}
