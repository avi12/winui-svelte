import { Symbology } from "./barcode-types.ts";
import { checkDigitOf, encodeCode128, encodeEan } from "./test-support/linear-encoder.ts";
import { blur, embed, gridFromBars, render } from "./test-support/render.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { clutter, detect, only } from "#src/barcode/test-support/detect.js";

const BAR_HEIGHT_MODULES = 30;

const EAN_13 = `590123412345${checkDigitOf("590123412345")}`;

const EAN_13_PARITY_ZERO = `400638133393${checkDigitOf("400638133393")}`;

const UPC_A = `03600029145${checkDigitOf("03600029145")}`;

const EAN_8 = `9638507${checkDigitOf("9638507")}`;

function bars({ modules, scale, ...extra }: {
  readonly modules: readonly boolean[];
  readonly scale: number;
  readonly quarterTurns?: number;
  readonly quietModules?: number;
}) {
  return render({
    grid: gridFromBars({
      bars: modules,
      height: BAR_HEIGHT_MODULES
    }),
    scale,
    ...extra
  });
}

test("the check digit makers agree with known codes", async () => {
  assert.equal(EAN_13, "5901234123457");
  assert.equal(UPC_A, "036000291452");
  assert.equal(EAN_8, "96385074");
});

test("EAN-13, UPC-A, EAN-8 and Code 128 are read", async () => {
  const cases: readonly (readonly [Symbology, string, readonly boolean[]])[] = [
    [Symbology.EAN_13, EAN_13, encodeEan(EAN_13)],
    [Symbology.EAN_13, EAN_13_PARITY_ZERO, encodeEan(EAN_13_PARITY_ZERO)],
    [Symbology.UPC_A, UPC_A, encodeEan(UPC_A)],
    [Symbology.EAN_8, EAN_8, encodeEan(EAN_8)],
    [Symbology.CODE_128, "Hello-128", encodeCode128("Hello-128")],
    [Symbology.CODE_128, "1234567890", encodeCode128("1234567890")],
    [Symbology.CODE_128, "A", encodeCode128("A")]
  ];
  for (const [format, text, modules] of cases) {
    for (const scale of [1, 2, 3, 7]) {
      const code = only(
        await detect(
          bars({
            modules,
            scale
          })
        )
      );
      assert.equal(code.format, format, `${text} at ${scale}`);
      assert.equal(code.text, text, `${text} at ${scale}`);
    }
  }
});

test("a linear code is read upside down and on its side, with bounds and corners", async () => {
  const modules = encodeEan(EAN_13);
  for (const quarterTurns of [0, 1, 2, 3]) {
    const code = only(
      await detect(
        bars({
          modules,
          scale: 3,
          quarterTurns
        })
      )
    );
    assert.equal(code.text, EAN_13, `turns ${quarterTurns}`);
    const isSideways = quarterTurns % 2 === 1;
    assert.equal(code.bounds.width, isSideways ? BAR_HEIGHT_MODULES * 3 : modules.length * 3, `width, turns ${quarterTurns}`);
    assert.equal(code.corners.length, 4);
  }
});

test("a linear code is found with no quiet zone, cropped to its bars", async () => {
  const modules = encodeEan(EAN_13);
  const code = only(
    await detect(
      bars({
        modules,
        scale: 3,
        quietModules: 0
      })
    )
  );
  assert.equal(code.text, EAN_13);
  assert.deepEqual(code.bounds, {
    x: 0,
    y: 0,
    width: modules.length * 3,
    height: BAR_HEIGHT_MODULES * 3
  });
  const crop = only(
    await detect(
      bars({
        modules: encodeCode128("crop"),
        scale: 2,
        quietModules: 0
      })
    )
  );
  assert.equal(crop.text, "crop");
});

test("a linear code among clutter is found at its place in the image", async () => {
  const modules = encodeEan(EAN_13);
  const symbol = bars({
    modules,
    scale: 2
  });
  const image = embed({
    image: symbol,
    width: 480,
    height: 300,
    offset: {
      x: 100,
      y: 120
    },
    fill: clutter
  });
  const code = only(
    await detect({
      ...image,
      formats: [Symbology.EAN_13]
    })
  );
  assert.equal(code.text, EAN_13);
  assert.ok(code.bounds.x >= 100 && code.bounds.x + code.bounds.width <= 100 + symbol.width);
  assert.ok(code.bounds.y >= 120 && code.bounds.y + code.bounds.height <= 120 + symbol.height);
});

test("a corrupt check digit is not accepted, and a blurred symbol still reads", async () => {
  const wrong = `${EAN_13.slice(0, 12)}${(Number(EAN_13.slice(12)) + 1) % 10}`;
  assert.deepEqual(
    await detect(
      bars({
        modules: encodeEan(wrong),
        scale: 3
      })
    ), []
  );
  assert.equal(
    only(
      await detect(
        blur({
          image: bars({
            modules: encodeEan(EAN_13),
            scale: 4
          }),
          radius: 1
        })
      )
    ).text, EAN_13
  );
});

test("the formats option decides how a UPC-A symbol is reported", async () => {
  const image = bars({
    modules: encodeEan(UPC_A),
    scale: 3
  });
  assert.equal(
    only(
      await detect({
        ...image,
        formats: [Symbology.UPC_A]
      })
    ).text, UPC_A
  );
  const asEan = only(
    await detect({
      ...image,
      formats: [Symbology.EAN_13]
    })
  );
  assert.equal(asEan.format, Symbology.EAN_13);
  assert.equal(asEan.text, `0${UPC_A}`);
  assert.deepEqual(
    await detect({
      ...image,
      formats: [Symbology.CODE_128, Symbology.EAN_8]
    }), []
  );
});
