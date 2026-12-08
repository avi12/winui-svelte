import type * as I18nModule from "#src/i18n/i18n.svelte.js";
import type * as InkModule from "#src/input/ink/ink.js";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// Editing `createI18n` or `createInk` reaches the objects already made.

const repository = path.join(import.meta.dirname, "..", "..");

test("an existing translator and ink recorder run the edited code", async () => {
  const harness = await startSwapHarness("module-swap");
  const i18nSource = readFileSync(path.join(repository, "src/i18n/i18n.svelte.ts"), "utf8").replaceAll("\"./", "\"#src/i18n/").replaceAll(/(#src\/i18n\/[\w-]+)\.ts"/gu, "$1.js\"");
  const inkSource = readFileSync(path.join(repository, "src/input/ink/ink.ts"), "utf8");
  const i18nFile = harness.write({
    name: "i18n.svelte.ts",
    code: i18nSource
  });
  const inkFile = harness.write({
    name: "ink.ts",
    code: inkSource
  });
  const { runner } = harness;
  try {
    const { createI18n } = await runner.import<typeof I18nModule>(i18nFile);
    const { createInk } = await runner.import<typeof InkModule>(inkFile);
    const i18n = createI18n({
      locale: "en",
      resources: ({ key }) => `text of ${key}`
    });
    const ink = createInk();
    const caps: string[] = [];
    const context = {
      strokeStyle: "",
      lineWidth: 0,
      lineCap: "",
      globalCompositeOperation: "",
      beginPath() {},
      moveTo() {},
      lineTo: () => caps.push(context.lineCap),
      stroke() {}
    };
    ink.down({
      event: {
        offsetX: 0,
        offsetY: 0,
        pointerId: 1,
        pointerType: "pen",
        pressure: 0.5,
        buttons: 1,
        getCoalescedEvents: () => []
      },
      context
    });
    await harness.settle();

    await harness.edit({
      file: i18nFile,
      code: i18nSource.replace("return message;", "return `new ${message}`;")
    });
    await harness.edit({
      file: inkFile,
      code: inkSource.replace("context.lineCap = \"round\"", "context.lineCap = \"square\"")
    });
    ink.redraw(context);
    assert.equal(i18n.t("a"), "new text of a");
    assert.deepEqual(caps, ["round", "square"]);
  } finally {
    await harness.close();
  }
});
