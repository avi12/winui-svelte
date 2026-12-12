import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { after, test } from "node:test";

import { z } from "zod";

import { missingPictureDiagnostics } from "#src/diagnostics/missing-picture.ts";
import { picturesOf } from "#src/pictures/document-pictures.ts";
import { settingsSchema } from "#src/settings/settings-schema.ts";
import { createProjects, documentOf, writeProjectFile } from "#src/testing/projects.ts";

// ide/picture-previews.spec.json is shared by the Kotlin plugin, the VS Code extension and this one; here the spots
// of its cases go through the picture pipeline of this plugin, with the library's own IDE data and a real project

const SPEC_FILE = path.join(import.meta.dirname, "../../../picture-previews.spec.json");
const spec = z
  .object({
    cases: z.object({
      spots: z.array(
        z.object({
          kind: z.enum(["plain", "expression", "keys"]),
          attribute: z.string(),
          text: z.string(),
          bindings: z.record(z.string(), z.string()).optional(),
          expected: z.array(
            z.object({
              value: z.string(),
              variant: z.enum(["any", "light", "dark"])
            })
          )
        })
      ),
      resolutions: z.array(
        z.object({
          value: z.string(),
          expected: z.object({
            kind: z.string(),
            candidates: z.array(z.string()).optional()
          })
        })
      )
    })
  })
  .parse(JSON.parse(await readFile(SPEC_FILE, "utf8"))).cases;
const projects = await createProjects();
after(() => projects.remove());
const MARKUP = await writeProjectFile({
  project: projects.dependent,
  name: "App.svelte",
  content: ""
});
const SCRIPT = await writeProjectFile({
  project: projects.dependent,
  name: "tray.ts",
  content: ""
});
const settings = settingsSchema.parse({ isRemotePicturesEnabled: false });

function sourceOf({ kind, attribute, text, bindings }: (typeof spec.spots)[number]) {
  const constants = Object.entries(bindings ?? {})
    .map(([name, value]) => `const ${name} = "${value}";`)
    .join("\n");
  if (kind === "keys") {
    return {
      path: SCRIPT,
      text: `${constants}\n${text}`
    };
  }

  return {
    path: MARKUP,
    text: `<script>\n${constants}\n</script>\n<TrayIcon ${attributeOf({
      kind,
      attribute,
      text
    })} />`
  };
}

function attributeOf({ kind, attribute, text }: { kind: string; attribute: string; text: string }) {
  const isVariantKey = attribute !== "icon";
  if (isVariantKey) {
    return `icon={{ ${attribute}: "${text}" }}`;
  }

  return kind === "plain" ? `icon="${text}"` : `icon=${text}`;
}

test("the spots of every case of the spec are the pictures the plugin finds, with their taskbar variants", async () => {
  for (const found of spec.spots) {
    const source = sourceOf(found);
    const pictures = await picturesOf({
      document: documentOf(source),
      settings
    });
    assert.deepEqual(
      pictures.map(({ spot }) => ({
        value: spot.value,
        variant: spot.variant
      })),
      found.expected,
      found.text
    );
  }
});

test("a local picture of the spec that is not in the project is reported once, where it is written", async () => {
  const locals = spec.resolutions.filter(
    ({ expected }) => expected.kind === "local" && !expected.candidates?.[0]?.includes("..")
  );
  const [first] = locals.filter(({ value }) => /^[\w.-]+\.(png|ico|jpg)$/u.test(value));
  assert.ok(first, "the spec has a plain local picture");
  const text = `<TrayMenuItem id="a" label="A" icon="${first.value}" />`;
  const diagnostics = missingPictureDiagnostics(
    await picturesOf({
      document: documentOf({
        path: MARKUP,
        text
      }),
      settings
    })
  );
  assert.equal(diagnostics.length, 1);
  assert.equal(text.slice(diagnostics[0]?.start, diagnostics[0]?.end), first.value);
});
