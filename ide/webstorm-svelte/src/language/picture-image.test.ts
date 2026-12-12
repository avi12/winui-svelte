import assert from "node:assert/strict";
import { test } from "node:test";

import { imageOfDataUri } from "#src/language/picture-image.ts";
import { svgSize } from "#src/language/svg-size.ts";

test("a PNG is handed over as it is", () => {
  assert.deepEqual(imageOfDataUri({ dataUri: "data:image/png;base64,AAAA" }), { png: "AAAA" });
});

test("an SVG is handed over as its source, whether it is base64 or percent-encoded", () => {
  const source = '<svg xmlns="http://www.w3.org/2000/svg"/>';
  const base64 = `data:image/svg+xml;base64,${Buffer.from(source).toString("base64")}`;
  assert.deepEqual(imageOfDataUri({ dataUri: base64 }), { svg: source });
  assert.deepEqual(imageOfDataUri({ dataUri: `data:image/svg+xml,${encodeURIComponent(source)}` }), { svg: source });
});

test("a JPEG is wrapped in an SVG that embeds it", () => {
  const image = imageOfDataUri({ dataUri: "data:image/jpeg;base64,AAAA" });
  assert.equal(
    image !== undefined && "svg" in image && image.svg.includes('xlink:href="data:image/jpeg;base64,AAAA"'),
    true
  );
});

test("a picture with a background is always wrapped, on that background", () => {
  const image = imageOfDataUri({
    dataUri: "data:image/png;base64,AAAA",
    background: "#202020"
  });
  assert.equal(
    image !== undefined && "svg" in image && image.svg.includes('<rect width="1" height="1" fill="#202020"/>'),
    true
  );
});

test("a string that is not a data URI is no image", () => {
  assert.equal(imageOfDataUri({ dataUri: "tray.png" }), undefined);
});

test("the size an SVG states on its root is read, and none is none", () => {
  assert.deepEqual(svgSize('<svg xmlns="x" width="64" height="12.5"></svg>'), {
    width: 64,
    height: 12.5
  });
  assert.equal(svgSize('<svg viewBox="0 0 1 1"></svg>'), undefined);
});
