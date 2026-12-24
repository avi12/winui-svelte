import { jsonSchema } from "#src/messaging/json.js";
import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED, type Report, reportedNumber } from "#test/support/example-process.ts";
import { windowPixels } from "#test/graphics/window-pixels.ts";
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { z } from "zod";

// The text CSS example (examples/text-css) in a real WinUI window, off screen:
// what each property set is read back from the TextBlocks (their sizes, their
// text and the properties themselves), an accent from the parts of the controls
// that draw it, and a text shadow from the pixels. Skipped where the Windows
// App SDK was not restored.

const TIMEOUT_MILLISECONDS = 300_000;
const START_MILLISECONDS = 200_000;
const FONT_SIZE = 24;
const LINE_HEIGHT = 2;
const SLACK = 0.1;
const ACCENT = "c42b1c";
const BOTH_LINES = 3;
const ITALIC = 2;
const CONDENSED = 3;
const REGULAR = 400;
const BOLD = 700;
const WORD_FONT_SIZE = 30;
const LOUD_FONT_SIZE = 40;
const CHOSEN_FONT_SIZE = 12;
const INDENT = 40;
// Three letters have two spaces between them, of 3px each.
const LETTER_SPACES = 6;
const BODY_FONT_SIZE = 14;
const TITLE_FONT_SIZE = 28;
// The height of Segoe UI's capitals, as a share of the font size.
const CAPITAL_SHARE = 0.7;
// The first text is a block 40px high at the corner of the page; its shadow is 120px to the right.
const SHADOW_X = 135;
const MIDDLE_Y = 27;
const PAGE_COLOR = "E0F0FF";
const CHANNEL_MAXIMUM = 255;
const CHANNEL_SLACK = 40;

const readingSchema = z.object({
  width: z.number(),
  height: z.number(),
  text: z.string().optional(),
  fontSize: z.number().optional()
}).catchall(jsonSchema);

const partSchema = z.object({
  color: z.string(),
  weight: z.number(),
  fontSize: z.number(),
  fontStyle: z.number()
});
const partsSchema = z.object({
  word: partSchema,
  chosen: partSchema,
  plain: partSchema
});

function assertNear({ actual, expected, message }: {
  actual: number;
  expected: number;
  message: string;
}) {
  assert.ok(Math.abs(actual - expected) <= SLACK, `${message}: ${actual} is not near ${expected}`);
}

describe("the text properties of CSS on real text blocks and controls", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, () => {
  let example: ExampleProcess | null = null;
  let report: Report = {};

  function read(name: string) {
    return readingSchema.parse(report[name]);
  }

  before(async () => {
    example = ExampleProcess.start({ entry: "examples/text-css/main.ts" });
    await example.ask({
      command: {
        cmd: "stats"
      },
      kind: "stats",
      timeoutMilliseconds: START_MILLISECONDS
    });
    report = await example.settled({
      command: {
        cmd: "stats"
      },
      kind: "stats"
    });
  });

  after(() => example?.stop());

  test("a line height as a number and a letter spacing in px follow the font size of another rule", () => {
    assertNear({
      actual: read("tall").height,
      expected: FONT_SIZE * LINE_HEIGHT,
      message: "line-height: 2"
    });
    assertNear({
      actual: read("spaced").width - read("plain").width,
      expected: LETTER_SPACES,
      message: "letter-spacing: 3px"
    });
  });

  test("a trimmed text is as high as its capitals", () => {
    assertNear({
      actual: read("trimmed").height / FONT_SIZE,
      expected: CAPITAL_SHARE,
      message: "text-box: trim-both cap alphabetic"
    });
  });

  test("white-space: pre keeps the line break of a text prop, and text-indent moves the first line", () => {
    assertNear({
      actual: read("kept").height,
      expected: read("plain").height * 2,
      message: "white-space: pre"
    });
    assertNear({
      actual: read("indented").width - read("rich").width,
      expected: INDENT,
      message: "text-indent: 40px"
    });
  });

  test("two decoration lines, a font shorthand with keywords and a system font are what the TextBlock has", () => {
    assert.equal(read("bothLines")["decorations"], BOTH_LINES);
    assert.equal(read("menu").fontSize, BODY_FONT_SIZE);
    const keyword = read("keyword");
    assert.deepEqual([keyword.fontSize, keyword["fontStyle"], keyword["fontStretch"]], [TITLE_FONT_SIZE, ITALIC, CONDENSED]);
  });

  test("the emoji form, the text size, the contrast and the reading order are set", () => {
    const settings = read("settings");
    assert.deepEqual([settings["isColorFont"], settings["isTextScaled"], settings["contrast"], settings["readingOrder"]], [false, false, 0, 1]);
  });

  test("text-transform writes the wide form of an element's text", () => {
    assert.equal(read("wide").text, "ＡＢ\u3000１");
  });

  test("accent-color is what the controls inside draw their accent in", () => {
    assert.deepEqual(report["accents"], {
      check: ACCENT,
      toggle: ACCENT,
      slider: ACCENT,
      progress: ACCENT
    });
  });

  test("text-shadow draws the letters again beside them", () => {
    assert.ok(example !== null);
    const [shadow] = windowPixels({
      pid: example.pid,
      scale: reportedNumber({
        report,
        field: "scale"
      }),
      origin: PAGE_COLOR,
      points: [{
        x: SHADOW_X,
        y: MIDDLE_Y
      }]
    });
    assert.ok(shadow, "the window was captured");
    const isRed = shadow.r > CHANNEL_MAXIMUM - CHANNEL_SLACK && shadow.g < CHANNEL_SLACK && shadow.b < CHANNEL_SLACK;
    assert.ok(isRed, `the shadow is red: ${JSON.stringify(shadow)}`);
  });

  test("a class styles a part of a text, under the props it has, and gives the values back", async () => {
    const styled = {
      color: ACCENT,
      weight: BOLD
    };
    const { word, chosen, plain } = partsSchema.parse(report["parts"]);
    assert.deepEqual(word, {
      ...styled,
      fontSize: LOUD_FONT_SIZE,
      fontStyle: ITALIC
    });
    assert.deepEqual(chosen, {
      ...styled,
      fontSize: CHOSEN_FONT_SIZE,
      fontStyle: 0
    });
    assert.deepEqual(plain, {
      color: "000000",
      weight: REGULAR,
      fontSize: FONT_SIZE,
      fontStyle: 0
    });

    example?.send({ cmd: "quiet" });
    const after = await example?.ask({
      command: {
        cmd: "stats"
      },
      kind: "stats"
    });
    assert.deepEqual(partsSchema.parse(after?.["parts"]).word, {
      ...styled,
      fontSize: WORD_FONT_SIZE,
      fontStyle: 0
    });
  });

  test("overflow-wrap: anywhere breaks a long word, and normal does not", () => {
    assert.ok(read("withinWords").height > read("wholeWords").height);
  });
});
