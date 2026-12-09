import type { Rectangle } from "#test/graphics/window-pixels.ts";
import { BRIGHT_GREEN, brightRectangleOf, BrightWindow, isNear } from "./bright-window.ts";
import type { Color } from "./bright-window.ts";
import type { Rectangle as PixelsRectangle } from "./window-pixels.ts";
import { screenCapture } from "./window-pixels.ts";
import { MediaDevices } from "#src/web-apis/capture/media-devices.js";
import type { MediaStreamTrack } from "#src/web-apis/capture/media-devices.js";
import { ImageCapture } from "#src/web-apis/capture/screen-capture.js";
import { DisplayArea } from "#winui/microsoft/ui/windowing/DisplayArea";
import assert from "node:assert/strict";

const SETTLE_MILLISECONDS = 1500;

export const CHANNELS = 4;

export const INSET = 20;

export const PAST_EDGE = 100;

export const SHRUNK_EDGE = 100;

export const JPEG_QUALITY = 0.9;

export const JPEG_START = [0xff, 0xd8];

export const BLACK = {
  r: 0,
  g: 0,
  b: 0
};

interface PixelGrid {
  readonly pixels: Uint8Array | Uint8ClampedArray;
  readonly width: number;
}

export function colorAt({ frame, x, y }: {
  frame: PixelGrid;
  x: number;
  y: number;
}) {
  const start = (y * frame.width + x) * CHANNELS;
  return {
    r: frame.pixels[start] ?? 0,
    g: frame.pixels[start + 1] ?? 0,
    b: frame.pixels[start + 2] ?? 0
  } satisfies Color;
}

export function assertColor({ frame, x, y, expected, label }: {
  frame: PixelGrid;
  x: number;
  y: number;
  expected: Color;
  label: string;
}) {
  const color = colorAt({
    frame,
    x,
    y
  });
  assert.ok(
    isNear({
      color,
      expected
    }), `${label}: ${JSON.stringify(color)} at ${x},${y} is not near ${JSON.stringify(expected)}`
  );
}

// The four corners of a work area, where the bright window may sit.
function cornersOf(workArea: Rectangle) {
  const { width, height } = brightRectangleOf(workArea);
  const right = workArea.x + workArea.width - width;
  const bottom = workArea.y + workArea.height - height;
  return [
    {
      x: right,
      y: bottom
    },
    {
      x: workArea.x,
      y: workArea.y
    },
    {
      x: right,
      y: workArea.y
    },
    {
      x: workArea.x,
      y: bottom
    }
  ].map(corner => ({
    ...corner,
    width,
    height
  }));
}

// A place where the bright window shows: nothing else covers it, which is when it reads green at its corners.
export async function openBrightWindow() {
  const candidates = [...DisplayArea.findAll() ?? []].flatMap(area => cornersOf(area.workArea).map(bright => ({
    area,
    bright
  })));
  for (const { area, bright } of candidates) {
    const opened = await BrightWindow.open(bright);
    await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
    const probes = [
      {
        x: INSET,
        y: INSET
      },
      {
        x: bright.width - INSET,
        y: bright.height - INSET
      }
    ];
    const seen = screenCapture({
      rectangle: bright satisfies PixelsRectangle,
      points: probes
    });
    const isUncovered = seen.every(color => isNear({
      color,
      expected: BRIGHT_GREEN
    }));
    if (isUncovered) {
      return {
        window: opened,
        bright,
        monitor: area.outerBounds,
        displayId: area.displayId.value
      };
    }

    opened.close();
  }

  return null;
}

export function devicesOf() {
  const mediaDevices: unknown = navigator.mediaDevices;
  assert.ok(mediaDevices instanceof MediaDevices);
  return mediaDevices;
}

// One frame of a track, as a grid of RGBA pixels; the bitmap is closed.
export async function grab(track: MediaStreamTrack) {
  const bitmap = await new ImageCapture(track).grabFrame();
  try {
    const { data, width, height } = bitmap.toImageData();
    return {
      pixels: data,
      width,
      height
    };
  } finally {
    bitmap.close();
  }
}
