import { DataTransfer } from "#src/data-transfer/data-transfer.js";
import type { Position } from "./drag-event.ts";
import { applyDragImage } from "./drag-image.ts";
import type { DragImageSource } from "./drag-image.ts";
import { addDragHandler } from "./drag-source.ts";
import type { DragControl } from "./drag-source.ts";
import { nativeFileOfBytes } from "#src/data-transfer/package/native-file.js";
import { createImageBitmap } from "#src/web-apis/images/images.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import { CanvasElement } from "#src/win2d/context-2d/element/canvas-element.js";
import { ImageData } from "#src/win2d/context-2d/content/image-data.js";
import { roInitialize } from "@microsoft/dynwinrt";
import { bytesOf } from "#src/winrt/winrt-buffers.js";
import { BitmapAlphaMode } from "#winui/windows/graphics/imaging/BitmapAlphaMode";
import type { SoftwareBitmap } from "#winui/windows/graphics/imaging/SoftwareBitmap";
import { Buffer as WinrtBuffer } from "#winui/windows/storage/streams/Buffer";
import assert from "node:assert/strict";
import { test } from "node:test";

// The pixel path runs against the real SoftwareBitmap (no window, no drag);
// WinUI's DragUI and BitmapImage are stand-ins.

roInitialize();
initWindowsAppSdk();

// One pixel of half transparent red, and the premultiplied BGRA WinUI wants.
const RGBA = [255, 0, 0, 128];
const BGRA = [0, 0, 128, 128];
const PIXEL = new ImageData(new Uint8ClampedArray(RGBA), 1, 1);
const PIXEL_SOURCE = { toImageData: () => PIXEL };
const HOTSPOT = {
  x: 3,
  y: -4
};

function recorder() {
  const bitmaps: SoftwareBitmap[] = [];
  const images: string[] = [];
  const anchors: Position[] = [];
  return {
    bitmaps,
    images,
    anchors,
    setContentFromSoftwareBitmap(bitmap: SoftwareBitmap, anchor: Position) {
      bitmaps.push(bitmap);
      anchors.push(anchor);
    },
    setContentFromBitmapImage(image: string, anchor: Position) {
      images.push(image);
      anchors.push(anchor);
    }
  };
}

const fakeImages = {
  fromUri: (uri: string) => `uri ${uri}`,
  fromBytes: (bytes: Uint8Array) => Promise.resolve(`bytes ${bytes.join(",")}`)
};

async function applied(image: DragImageSource) {
  const visual = recorder();
  await applyDragImage({
    picture: {
      image,
      hotspot: HOTSPOT
    },
    visual,
    images: fakeImages
  });
  return visual;
}

function bytesOfBitmap(bitmap: SoftwareBitmap | undefined) {
  assert.ok(bitmap);
  const buffer = new WinrtBuffer(RGBA.length);
  bitmap.copyToBuffer(buffer);
  return [...bytesOf(buffer)];
}

test("an ImageBitmap and a canvas become premultiplied BGRA software bitmaps at the hotspot", async () => {
  const canvas = new CanvasElement({
    width: 1,
    height: 1
  });
  canvas.getContext("2d")?.putImageData(PIXEL, 0, 0);
  for (const source of [await createImageBitmap(PIXEL), canvas]) {
    const visual = await applied(source);
    const [bitmap] = visual.bitmaps;
    assert.equal(bitmap?.bitmapAlphaMode, BitmapAlphaMode.Premultiplied);
    assert.deepEqual(bytesOfBitmap(bitmap), BGRA);
    assert.deepEqual(visual.anchors, [HOTSPOT]);
  }
});

test("a picture file, a data URI and an address become bitmap images", async () => {
  const file = nativeFileOfBytes({
    name: "a.png",
    type: "image/png",
    content: new Uint8Array([1, 2])
  });
  assert.deepEqual((await applied(file)).images, ["bytes 1,2"]);
  assert.deepEqual((await applied("data:image/png;base64,AwQ=")).images, ["bytes 3,4"]);
  assert.deepEqual((await applied("ms-appx:///a.png")).images, ["uri ms-appx:///a.png"]);
});

test("a picture that cannot be made leaves WinUI's own preview", async () => {
  const closed = await createImageBitmap(PIXEL);
  closed.close();
  const text = nativeFileOfBytes({
    name: "a.txt",
    type: "text/plain",
    content: new Uint8Array([1])
  });
  const empty = {
    width: 0,
    height: 0,
    getContext: () => null
  };
  for (const source of [closed, text, empty]) {
    const visual = await applied(source);
    assert.deepEqual(visual.anchors, []);
  }
});

test("setDragImage keeps the last picture, with a whole-number hotspot", () => {
  const transfer = new DataTransfer();
  transfer.setDragImage("first.png", 1, 1);
  transfer.setDragImage("last.png", 2.7, Number.NaN);
  assert.deepEqual(transfer.dragImage, {
    image: "last.png",
    hotspot: {
      x: 2,
      y: 0
    }
  });
});

test("a drag source sets the picture on DragUI before the drag starts", async () => {
  let start: (sender: unknown, args: unknown) => void = () => undefined;
  const control: DragControl = {
    canDrag: false,
    onDragStarting(callback) {
      start = callback;
      return () => undefined;
    },
    onDropCompleted: () => () => undefined
  };
  addDragHandler({
    control,
    type: "dragstart",
    handler: event => event.dataTransfer.setDragImage(PIXEL_SOURCE, HOTSPOT.x, HOTSPOT.y)
  });
  const dragUI = recorder();
  const completion = Promise.withResolvers<number>();
  start(control, {
    cancel: false,
    allowedOperations: 0,
    data: {},
    dragUI,
    getDeferral: () => ({ complete: () => completion.resolve(dragUI.bitmaps.length) })
  });
  assert.equal(await completion.promise, 1);
});
