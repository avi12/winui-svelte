import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";

import type { Inlay } from "intellij-svelte/entrypoints";
import { z } from "zod";

import { cssPreviewHover } from "#src/hover/css-preview-hover.ts";
import { cssPreviewInlays } from "#src/inlays/css-preview-inlays.ts";
import { settingsSchema } from "#src/settings/settings-schema.ts";

// ide/css-previews.spec.json is shared by the Kotlin plugin, the VS Code extension and this one; here its inputs go
// through the providers of this plugin, so what an editor draws and says is what the spec says

const SPEC_FILE = path.join(import.meta.dirname, "../../../css-previews.spec.json");
const spec = z
  .object({
    gradients: z.array(
      z.object({
        value: z.string(),
        expected: z.array(z.unknown())
      })
    ),
    contrasts: z.array(
      z.object({
        foreground: z.string(),
        background: z.string(),
        label: z.string()
      })
    ),
    easings: z.array(
      z.object({
        value: z.string(),
        samples: z.array(z.number()).nullable()
      })
    ),
    media: z.array(
      z.object({
        environment: z.object({
          theme: z.enum(["light", "dark"]),
          isReducedMotion: z.boolean(),
          width: z.number(),
          height: z.number()
        }),
        condition: z.string(),
        matches: z.boolean().nullable()
      })
    ),
    shadows: z.array(
      z.object({
        property: z.string(),
        value: z.string(),
        depth: z.number().nullable()
      })
    ),
    infos: z.array(
      z.object({
        property: z.string(),
        source: z.string(),
        expected: z
          .object({
            isSupported: z.boolean(),
            reason: z.string()
          })
          .nullable()
      })
    )
  })
  .parse(JSON.parse(await readFile(SPEC_FILE, "utf8")));
const FOREGROUND = "#d4d4d4";
const MEDIA_ANSWERS = new Map([
  [true, "now: yes"],
  [false, "now: no"],
  [null, "now: unknown"]
]);

async function inlaysOf({
  text,
  settings = settingsSchema.parse({})
}: {
  text: string;
  settings?: ReturnType<typeof settingsSchema.parse>;
}) {
  const inlays: Inlay[] = await cssPreviewInlays({
    text,
    settings,
    foreground: FOREGROUND
  });
  return inlays;
}

test("a gradient the spec parses gets a bar, and one it does not gets none", async () => {
  for (const { value, expected } of spec.gradients) {
    const inlays = await inlaysOf({ text: `<style>\n.a { background-image: ${value} }\n</style>` });
    assert.equal(inlays.length, expected.length, value);
  }
});

test("the contrast of every pair of the spec is the label after the text color", async () => {
  for (const { foreground, background, label } of spec.contrasts) {
    const inlays = await inlaysOf({
      text: `<style>\n.a { color: ${foreground}; background: ${background} }\n</style>`
    });
    assert.deepEqual(
      inlays.map(inlay => inlay.tooltip),
      [label],
      `${foreground} on ${background}`
    );
  }
});

test("an easing the spec can sample gets a curve, and a value that is no easing gets none", async () => {
  for (const { value, samples } of spec.easings) {
    const inlays = await inlaysOf({ text: `<style>\n.a { transition-timing-function: ${value} }\n</style>` });
    assert.equal(inlays.length, samples === null ? 0 : 1, value);
  }
});

test("every media condition of the spec gets the answer the spec gives in its environment", async () => {
  for (const { environment, condition, matches } of spec.media) {
    const settings = settingsSchema.parse({
      mediaTheme: environment.theme,
      isMediaReducedMotion: environment.isReducedMotion,
      mediaWidth: environment.width,
      mediaHeight: environment.height
    });
    const inlays = await inlaysOf({
      text: `<style>\n@media ${condition} { .a { color: red } }\n</style>`,
      settings
    });
    assert.deepEqual(
      inlays.map(inlay => inlay.tooltip),
      [MEDIA_ANSWERS.get(matches)],
      condition
    );
  }
});

test("every shadow of the spec says its depth in the popup", async () => {
  for (const { property, value, depth } of spec.shadows) {
    if (depth === null) {
      continue;
    }

    const text = `<style>\n.a { ${property}: ${value} }\n</style>`;
    const found = await cssPreviewHover({
      text,
      offset: text.indexOf(value) + 1,
      settings: settingsSchema.parse({}),
      foreground: "#d4d4d4"
    });
    assert.equal(found?.html.includes(`${depth}`), true, `${property}: ${value}`);
  }
});

test("a property the spec says has no WinUI meaning gives its reason in the popup", async () => {
  for (const { property, source, expected } of spec.infos.flatMap(info =>
    info.expected === null || info.expected.isSupported || info.source !== "rule"
      ? []
      : [
          {
            ...info,
            expected: info.expected
          }
        ]
  )) {
    const text = `<style>\n.a { ${property}: x }\n</style>`;
    const found = await cssPreviewHover({
      text,
      offset: text.indexOf(property) + 1,
      settings: settingsSchema.parse({}),
      foreground: "#d4d4d4"
    });
    assert.equal(found?.html.includes(expected.reason), true, `${property} (${source})`);
  }
});
