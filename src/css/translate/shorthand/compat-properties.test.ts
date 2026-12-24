import { textTransforms } from "#src/css/runtime/sheets/text-transforms.js";
import { lower } from "#src/css/translate/properties/test-support/fixtures.js";
import { compatGroups } from "./compat-properties.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const WRAPPINGS: readonly (readonly [string, string])[] = [
  ["overflow-wrap: normal", "WrapWholeWords"],
  ["overflow-wrap: anywhere", "Wrap"],
  ["overflow-wrap: break-word; word-break: keep-all", "Wrap"],
  ["word-break: normal", "WrapWholeWords"],
  ["word-break: break-all; overflow-wrap: normal", "Wrap"],
  // Where words break is for the lines that wrap, whatever order the rule says it in.
  ["overflow-wrap: normal; text-wrap: wrap", "WrapWholeWords"],
  ["overflow-wrap: anywhere; text-wrap: nowrap", "NoWrap"],
  ["white-space: pre; word-break: break-all", "NoWrap"],
  ["line-clamp: 2; overflow-wrap: normal", "WrapWholeWords"]
];

for (const [declarations, wrapping] of WRAPPINGS) {
  test(declarations, () => {
    const { setters, errors } = lower({
      elementType: "text-block",
      declarations
    });
    assert.deepEqual(errors, []);
    assert.equal(new Map(setters).get("TextWrapping"), wrapping);
  });
}

test("a word an overflow-wrap does not take lists the ones it does", () => {
  assert.match(
    lower({
      elementType: "text-block",
      declarations: "overflow-wrap: hard"
    }).errors.join(), /overflow-wrap: expected one of normal, break-word, anywhere/u
  );
});

// The text a control shows once the group has written a `text-transform` to it.
function shown({ value, text }: {
  value: string;
  text: string;
}) {
  const { writes, errors } = lower({
    elementType: "text-block",
    declarations: `text-transform: ${value}`
  });
  assert.deepEqual(errors, []);
  const [[target, written] = ["", ""]] = writes;
  const control = {};
  const handler = compatGroups().flatMap(group => "writes" in group ? Object.entries(group.writes) : []).find(([name]) => name === target)?.[1];
  let refreshes = 0;
  const undo = handler?.({
    control,
    value: written,
    // The transform touches no WinUI property, so any use of the seam would throw.
    native: new Proxy(Object.create(null), {}),
    refreshText() {
      refreshes++;
    }
  });
  const result = textTransforms.get(control)?.(text);
  assert.equal(refreshes, 1);
  undo?.();
  assert.equal(textTransforms.get(control), undefined);
  return result;
}

test("full-width writes the wide form of ASCII and of half-width kana, after the case", () => {
  assert.equal(
    shown({
    value: "full-width",
    text: "Ab 1!~ ｶﾞ"
  }), "Ａｂ\u3000１！～\u3000ガ"
  );
  assert.equal(
    shown({
    value: "full-width uppercase",
    text: "ab"
  }), "ＡＢ"
  );
});

test("full-size-kana writes the small kana large", () => {
  assert.equal(
    shown({
    value: "full-size-kana",
    text: "ぁっゖァッヶㇰㇿ-あ"
  }), "あつけアツケクロ-あ"
  );
});

test("two cases at once, or a word that is none, is an error that says what goes together", () => {
  for (const value of ["uppercase lowercase", "full-width full-width", "math-auto"]) {
    assert.match(
      lower({
        elementType: "text-block",
        declarations: `text-transform: ${value}`
      }).errors.join(), /text-transform: expected none, or one of uppercase, lowercase and capitalize, with full-width or full-size-kana/u, value
    );
  }
});
