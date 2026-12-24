import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import type { Report } from "#test/support/example-process.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";

// test/css-functions in a real WinUI window, off screen and never activated:
// what math, custom properties, @function, if(), attr(), sibling-index() and
// the keywords every property takes make of the elements. Skipped where the
// Windows App SDK was not restored.

const TIMEOUT_MILLISECONDS = 300_000;
const NOT_SET = null;

const sizesSchema = z.record(
                      z.string(), z.object({
  // A width nothing sets is NaN, which JSON writes as null
  width: z.number().nullable(),
  opacity: z.number(),
  left: z.number()
})
                    );

function sizesOf(report: Report) {
  return sizesSchema.parse(report["sizes"]);
}

test("CSS functions, custom properties and keywords reach the elements", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const example = ExampleProcess.start({ entry: "test/css-functions/main.ts" });
  try {
    const sizes = sizesOf(
                    await example.ask({
      command: {
         cmd: "sizes" 
      },
      kind: "sizes",
      timeoutMilliseconds: 280_000
    })
                  );
    assert.deepEqual(sizes, {
      math: {
        width: 135,
        opacity: 0.25,
        left: 6
      },
      own: {
        width: 120,
        opacity: 1,
        left: 8
      },
      large: {
        width: 220,
        opacity: 1,
        left: 8
      },
      inherited: {
        width: 130,
        opacity: 1,
        left: 0
      },
      called: {
        width: 90,
        opacity: 1,
        left: 0
      },
      chosen: {
        width: 66,
        opacity: 1,
        left: 0
      },
      written: {
        width: 77,
        opacity: 1,
        left: 0
      },
      givenBack: {
        width: NOT_SET,
        opacity: 1,
        left: 0
      },
      layered: {
        width: 50,
        opacity: 0.5,
        left: 0
      },
      toggled: {
        width: 40,
        opacity: 1,
        left: 0
      },
      first: {
        width: 10,
        opacity: 1,
        left: 3
      },
      second: {
        width: 20,
        opacity: 1,
        left: 3
      },
      third: {
        width: 30,
        opacity: 1,
        left: 3
      }
    });

    example.send({ cmd: "widen" });
    const widened = await example.ask({
      command: {
         cmd: "sizes" 
      },
      kind: "sizes",
      isWanted: report => sizesOf(report)["toggled"]?.width !== sizes["toggled"]?.width
    }).catch(() => null);
    assert.equal(widened === null ? null : sizesOf(widened)["toggled"]?.width, 90, "a class that sets the custom property restyles the element");
  } finally {
    example.kill();
  }
});
