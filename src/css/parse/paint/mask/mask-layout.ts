import { lengthPixels, ZERO } from "#src/css/parse/paint/clip/clip-length.js";
import type { Length } from "#src/css/parse/paint/clip/clip-length.js";
import { MaskFit, MaskTiling } from "./mask-schema.ts";
import type { MaskLayer } from "./mask-schema.ts";

// Where the tiles of a mask layer go, in px: CSS Backgrounds' sizing, position
// and repeat, which masks share.

interface Size {
  readonly width: number;
  readonly height: number;
}

/** A rectangle in px. */
export interface Area extends Size {
  readonly x: number;
  readonly y: number;
}

const MINIMUM_TILE = 0.01;
const MINIMUM_SPACED_TILES = 2;

// The image's own proportions, or none for a gradient, which has no size of its own.
function fittedSize({ fit, area, natural }: {
  fit: (typeof MaskFit)[keyof typeof MaskFit];
  area: Size;
  natural: Size | null;
}) {
  const hasNoSize = natural === null || natural.width === 0 || natural.height === 0;
  if (hasNoSize) {
    return area;
  }

  const scales = [area.width / natural.width, area.height / natural.height];
  const scale = fit === MaskFit.COVER ? Math.max(...scales) : Math.min(...scales);
  return {
    width: natural.width * scale,
    height: natural.height * scale
  };
}

function lengthsSize({ width, height, area, natural }: {
  width: Length | null;
  height: Length | null;
  area: Size;
  natural: Size | null;
}) {
  const wide = width === null ? null : lengthPixels({
    length: width,
    reference: area.width
  });
  const tall = height === null ? null : lengthPixels({
    length: height,
    reference: area.height
  });
  const ratio = natural === null || natural.height === 0 ? null : natural.width / natural.height;
  const widthFromRatio = tall !== null && ratio !== null ? tall * ratio : natural?.width ?? area.width;
  const heightFromRatio = wide !== null && ratio !== null ? wide / ratio : natural?.height ?? area.height;
  return {
    width: wide ?? widthFromRatio,
    height: tall ?? heightFromRatio
  };
}

function tileSize({ size, area, natural }: {
  size: MaskLayer["size"];
  area: Size;
  natural: Size | null;
}) {
  const isFit = size === MaskFit.COVER || size === MaskFit.CONTAIN;
  if (isFit) {
    return fittedSize({
      fit: size,
      area,
      natural
    });
  }

  return lengthsSize({
    width: size?.width ?? null,
    height: size?.height ?? null,
    area,
    natural
  });
}

// One axis: how long a tile is, how far apart two start, where the first does, and whether it repeats.
function axisOf({ tiling, space, tile, position }: {
  tiling: MaskTiling | undefined;
  space: number;
  tile: number;
  position: Length;
}) {
  const isRounded = tiling === MaskTiling.ROUND;
  const length = isRounded ? space / Math.max(1, Math.round(space / tile)) : tile;
  const placed = lengthPixels({
    length: position,
    reference: space - length
  });
  const count = Math.floor(space / length);
  const isSpaced = tiling === MaskTiling.SPACE && count >= MINIMUM_SPACED_TILES;
  if (isSpaced) {
    return {
      length,
      step: length + (space - count * length) / (count - 1),
      start: 0,
      isRepeated: true
    };
  }

  return {
    length,
    step: length,
    start: placed,
    isRepeated: tiling !== MaskTiling.ONCE && tiling !== MaskTiling.SPACE
  };
}

/** The tiles of a mask layer: the first one, how far apart they start, and what of `clip` they fill. */
export interface MaskTiles {
  readonly tile: Area;
  readonly step: Size;
  readonly filled: Area;
}

// The part of `clip` along one axis that a tile that does not repeat covers.
function covered({ clipStart, clipLength, start, length, isRepeated }: {
  clipStart: number;
  clipLength: number;
  start: number;
  length: number;
  isRepeated: boolean;
}) {
  if (isRepeated) {
    return [clipStart, clipLength] as const;
  }

  const from = Math.max(clipStart, start);
  return [from, Math.max(0, Math.min(clipStart + clipLength, start + length) - from)] as const;
}

/** Lays a mask layer out over `area` (its origin box) and `clip`; null for an image that has no size there. */
export function maskTiles({ layer, area, clip, natural }: {
  layer: MaskLayer;
  area: Area;
  clip: Area;
  /** The size of the image file; null for a gradient */
  natural: Size | null;
}) {
  const size = tileSize({
    size: layer.size,
    area,
    natural
  });
  const isEmpty = size.width < MINIMUM_TILE || size.height < MINIMUM_TILE;
  if (isEmpty) {
    return null;
  }

  const across = axisOf({
    tiling: layer.across,
    space: area.width,
    tile: size.width,
    position: layer.position?.x ?? ZERO
  });
  const down = axisOf({
    tiling: layer.down,
    space: area.height,
    tile: size.height,
    position: layer.position?.y ?? ZERO
  });
  const tile = {
    x: area.x + across.start,
    y: area.y + down.start,
    width: across.length,
    height: down.length
  };
  const [x, width] = covered({
    clipStart: clip.x,
    clipLength: clip.width,
    start: tile.x,
    length: tile.width,
    isRepeated: across.isRepeated
  });
  const [y, height] = covered({
    clipStart: clip.y,
    clipLength: clip.height,
    start: tile.y,
    length: tile.height,
    isRepeated: down.isRepeated
  });
  return {
    tile,
    step: {
      width: across.step,
      height: down.step
    },
    filled: {
      x,
      y,
      width,
      height
    }
  } satisfies MaskTiles;
}
