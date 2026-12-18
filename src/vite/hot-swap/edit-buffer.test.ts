import { EditBuffer } from "#src/vite/hot-swap/edit-buffer.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const VLQ_CONTINUATION = 32;
const VLQ_DIGIT_BITS = 5;

function decodeSegment(segment: string) {
  const values: number[] = [];
  let value = 0;
  let shift = 0;
  for (const character of segment.split("")) {
    const digit = BASE64.indexOf(character);
    value += (digit % VLQ_CONTINUATION) * 2 ** shift;
    shift += VLQ_DIGIT_BITS;

    if (digit < VLQ_CONTINUATION) {
      values.push(value % 2 === 1 ? -(value - 1) / 2 : value / 2);
      value = 0;
      shift = 0;
    }
  }
  return values;
}

// Each mapped generated character with the original character it points to.
function mappedPairs({ code, original, mappings }: {
  code: string;
  original: string;
  mappings: string;
}) {
  const generatedLines = code.split("\n");
  const originalLines = original.split("\n");
  const pairs: string[][] = [];
  let sourceLine = 0;
  let sourceColumn = 0;
  for (const [iLine, row] of mappings.split(";").entries()) {
    let column = 0;
    for (const segment of row.split(",").filter(Boolean)) {
      const [columnDelta = 0, , lineDelta = 0, sourceDelta = 0] = decodeSegment(segment);
      column += columnDelta;
      sourceLine += lineDelta;
      sourceColumn += sourceDelta;
      pairs.push([generatedLines[iLine]?.[column] ?? "", originalLines[sourceLine]?.[sourceColumn] ?? ""]);
    }
  }
  return pairs;
}

test("an overwrite, a removal and an insertion land where the original said", () => {
  const buffer = new EditBuffer("let a = 1;\nlet b = 2;\n");
  buffer.overwrite({
    start: 8,
    end: 9,
    text: "10"
  });
  buffer.remove({
    start: 11,
    end: 15
  });
  buffer.appendLeft({
    position: 21,
    text: "// end"
  });
  assert.equal(buffer.result("a.js").code, "let a = 10;\nb = 2;// end\n");
});

test("insertions at one position keep their order and go before the text that starts there", () => {
  const buffer = new EditBuffer("abc");
  buffer.appendLeft({
    position: 1,
    text: "1"
  });
  buffer.appendLeft({
    position: 1,
    text: "2"
  });
  buffer.overwrite({
    start: 1,
    end: 2,
    text: "X"
  });
  assert.equal(buffer.result("a.js").code, "a12Xc");
});

test("an insertion after an overwrite stays, and one made before it is dropped", () => {
  const buffer = new EditBuffer("abcd");
  buffer.appendLeft({
    position: 2,
    text: "<dropped>"
  });
  buffer.overwrite({
    start: 1,
    end: 2,
    text: "X"
  });
  buffer.appendLeft({
    position: 2,
    text: "<kept>"
  });
  assert.equal(buffer.result("a.js").code, "aX<kept>cd");
});

test("prepend and append wrap the result", () => {
  const buffer = new EditBuffer("body");
  buffer.prepend("2 ");
  buffer.prepend("1 ");
  buffer.append(" 3");
  assert.equal(buffer.result("a.js").code, "1 2 body 3");
});

test("a replacement may cover an earlier edit, but not cut across one", () => {
  const buffer = new EditBuffer("abcdef");
  buffer.overwrite({
    start: 1,
    end: 3,
    text: "X"
  });
  assert.throws(() => buffer.overwrite({
    start: 2,
    end: 4,
    text: "Y"
  }), RangeError);
  buffer.overwrite({
    start: 0,
    end: 4,
    text: "Z"
  });
  assert.equal(buffer.result("a.js").code, "Zef");
});

test("an empty or outside range, or an insertion inside an edit, throws", () => {
  const buffer = new EditBuffer("abc");
  buffer.overwrite({
    start: 0,
    end: 2,
    text: "X"
  });
  assert.throws(() => buffer.overwrite({
    start: 1,
    end: 1,
    text: "Y"
  }), RangeError);
  assert.throws(() => buffer.overwrite({
    start: 2,
    end: 9,
    text: "Y"
  }), RangeError);
  assert.throws(() => buffer.appendLeft({
    position: 1,
    text: "Y"
  }), RangeError);
});

test("the source map carries the source and its content", () => {
  const { map } = new EditBuffer("x").result("src/a.ts");
  assert.deepEqual(
    [map.version, map.sources, map.sourcesContent, map.names],
    [3, ["src/a.ts"], ["x"], []]
  );
});

test("every unedited character maps back to itself, across lines and inserted text", () => {
  const original = "const a = 1;\nconst b = 2;\n\nexport { a, b };\n";
  const buffer = new EditBuffer(original);
  buffer.prepend("import x from \"y\";\n");
  buffer.overwrite({
    start: 10,
    end: 11,
    text: "first\nsecond"
  });
  buffer.appendLeft({
    position: 26,
    text: "\n// added\n"
  });
  buffer.append("\n// end\n");
  const { code, map } = buffer.result("a.js");
  const pairs = mappedPairs({
    code,
    original,
    mappings: map.mappings
  });
  const mismatched = pairs.filter(([generated, mapped]) => generated !== mapped);
  assert.deepEqual(mismatched.map(([generated]) => generated), ["f", "s"]);
  assert.ok(pairs.length > original.length / 2);
});

test("an extracted range moves with its edits, and its text still maps to where it was", () => {
  const original = "const keep = 1;\nconst move = (a) => a + 1;\nexport { keep };\n";
  const start = original.indexOf("(a)");
  const end = original.indexOf(";\nexport");
  const buffer = new EditBuffer(original);
  buffer.overwrite({
    start: original.indexOf("a + 1"),
    end: original.indexOf("a + 1") + 1,
    text: "b"
  });
  const moved = buffer.extract({
    start,
    end
  });
  buffer.overwrite({
    start,
    end,
    text: "forward()"
  });
  buffer.prepend("\n");
  buffer.prepend(moved);
  buffer.prepend("const hoisted = ");
  const { code, map } = buffer.result("a.js");
  assert.equal(code, "const hoisted = (a) => b + 1\nconst keep = 1;\nconst move = forward();\nexport { keep };\n");
  const pairs = mappedPairs({
    code,
    original,
    mappings: map.mappings
  });
  const mismatched = pairs.filter(([generated, mapped]) => generated !== mapped);
  assert.deepEqual(mismatched.map(([generated]) => generated), ["b", "f"]);
});

test("an insertion at the end of an extracted range moves with it only when its owner starts inside", () => {
  const original = "f(() => 1);";
  const buffer = new EditBuffer(original);
  const end = original.indexOf(")", original.indexOf("1"));
  buffer.appendLeft({
    position: end,
    text: "}",
    isPersistent: true,
    owner: 2
  });
  buffer.appendLeft({
    position: end,
    text: "!",
    isPersistent: true
  });
  const moved = buffer.extract({
    start: 2,
    end
  });
  buffer.overwrite({
    start: 2,
    end,
    text: "g"
  });
  buffer.prepend(moved);
  assert.equal(buffer.result("a.js").code, "() => 1}f(g!);");
});
