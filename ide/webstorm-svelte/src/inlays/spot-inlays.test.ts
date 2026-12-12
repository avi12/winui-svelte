import { useTypeScript } from "winui-svelte-ide/editing/prop-types.ts";
import typescript from "typescript";
import assert from "node:assert/strict";
import { after, test } from "node:test";

import { spotInlays } from "#src/inlays/spot-inlays.ts";
import { createProjects, writeProjectFile } from "#src/testing/projects.ts";

const projects = await createProjects();
after(() => projects.remove());
const FOREGROUND = "#d4d4d4";
useTypeScript(typescript);
const TYPE_FIXTURES = [
  {
    name: "node_modules/winui-svelte/package.json",
    content: JSON.stringify({
      name: "winui-svelte",
      exports: {
        "./components": {
          types: "./components.d.ts"
        }
      }
    })
  },
  {
    name: "node_modules/winui-svelte/components.d.ts",
    content: 'export type GlyphInput = "Save" | "Play" | (string & Record<never, never>) | readonly number[];\n'
  },
  {
    name: "node_modules/svelte/package.json",
    content: JSON.stringify({
      name: "svelte",
      types: "./index.d.ts"
    })
  },
  {
    name: "node_modules/svelte/index.d.ts",
    content: "export {};\n"
  }
];
await Promise.all(
  TYPE_FIXTURES.map(fixture =>
    writeProjectFile({
      project: projects.dependent,
      ...fixture
    })
  )
);
const DEPENDENT = await writeProjectFile({
  project: projects.dependent,
  name: "A.svelte",
  content: ""
});
const UNRELATED = await writeProjectFile({
  project: projects.unrelated,
  name: "A.svelte",
  content: ""
});

async function offsetsOf({ text, path = DEPENDENT }: { text: string; path?: string }) {
  const inlays = await spotInlays({
    text,
    path,
    foreground: FOREGROUND
  });
  return inlays.map(inlay => inlay.offset);
}

function component(prop: string) {
  return `<script lang="ts">\n  import type { GlyphInput } from "winui-svelte/components";\n  let { glyph }: { ${prop} } = $props();\n</script>\n`;
}

function usage(name: string) {
  return `<script lang="ts">\n  import ${name} from "./${name}.svelte";\n</script>\n<${name} glyph="Save" />`;
}

test("an icon name gets its icon inside the string, before the name", async () => {
  const markup = '<FontIcon glyph="Save" />';
  assert.deepEqual(await offsetsOf({ text: markup }), [markup.indexOf("Save")]);
});

test("the icon is a character of the icon font in the editor text color", async () => {
  const [inlay] = await spotInlays({
    text: '<FontIcon glyph="Save" />',
    path: DEPENDENT,
    foreground: FOREGROUND
  });
  const svg = inlay !== undefined && "svg" in inlay.image ? inlay.image.svg : "";
  assert.equal(svg.includes("Segoe Fluent Icons"), true);
  assert.equal(svg.includes(`fill="${FOREGROUND}"`), true);
  assert.equal(svg.includes("&#59214;"), true);
  assert.equal(inlay?.tooltip, "Save");
});

test("every known name in an expression gets its icon", async () => {
  const markup = "<FontIcon glyph={isReady ? \"Save\" : 'Play'} />";
  assert.deepEqual(await offsetsOf({ text: markup }), [markup.indexOf("Save"), markup.indexOf("Play")]);
});

test("an unknown name in an expression gets no icon", async () => {
  assert.deepEqual(await offsetsOf({ text: '<FontIcon glyph={isReady ? "Nope" : count} />' }), []);
});

test("another component gets no icon", async () => {
  assert.deepEqual(await offsetsOf({ text: '<TextBlock glyph="Save" />' }), []);
});

test("an unknown name gets no icon", async () => {
  assert.deepEqual(await offsetsOf({ text: '<FontIcon glyph="Nope" />' }), []);
});

test("nothing is drawn without the dependency", async () => {
  assert.deepEqual(
    await offsetsOf({
      text: '<FontIcon glyph="Save" />',
      path: UNRELATED
    }),
    []
  );
});

test("a wrapper component whose glyph prop is a GlyphInput gets the icon", async () => {
  await writeProjectFile({
    project: projects.dependent,
    name: "FeatureCard.svelte",
    content: component("glyph: GlyphInput")
  });
  const markup = usage("FeatureCard");
  assert.deepEqual(await offsetsOf({ text: markup }), [markup.indexOf("Save")]);
});

test("a wrapper component glyph prop takes an expression", async () => {
  await writeProjectFile({
    project: projects.dependent,
    name: "FeatureCard.svelte",
    content: component("glyph: GlyphInput")
  });
  const markup = usage("FeatureCard").replace('glyph="Save"', 'glyph={isReady ? "Save" : "Play"}');
  assert.deepEqual(await offsetsOf({ text: markup }), [markup.indexOf("Save"), markup.indexOf("Play")]);
});

test("a wrapper component whose glyph prop is a string gets no icon", async () => {
  await writeProjectFile({
    project: projects.dependent,
    name: "Label.svelte",
    content: component("glyph: string")
  });
  assert.deepEqual(await offsetsOf({ text: usage("Label") }), []);
});

test("a color in a style directive gets a swatch before the color", async () => {
  const markup = '<Border style:color="yellow" />';
  assert.deepEqual(await offsetsOf({ text: markup }), [markup.indexOf("yellow")]);
});

test("a color prop gets a swatch of that color", async () => {
  const markup = '<Border background="#0af" />';
  const [inlay] = await spotInlays({
    text: markup,
    path: DEPENDENT,
    foreground: FOREGROUND
  });
  assert.equal(inlay?.offset, markup.indexOf("#0af"));
  assert.equal(inlay !== undefined && "svg" in inlay.image && inlay.image.svg.includes('fill="#00aaff"'), true);
});

test("each color of a style attribute gets one", async () => {
  const markup = '<Border style="color: red; width: 4px; background-color: blue" />';
  assert.deepEqual(await offsetsOf({ text: markup }), [markup.indexOf("red"), markup.indexOf("blue")]);
});

test("nothing is drawn for a color without the dependency", async () => {
  assert.deepEqual(
    await offsetsOf({
      text: '<Border style:color="yellow" />',
      path: UNRELATED
    }),
    []
  );
});

test("a font family gets its sample, in a markup prop, a style rule, a CSS file and a typed script value", async () => {
  const markup = '<TextBlock fontFamily="Arial" />';
  assert.deepEqual(await offsetsOf({ text: markup }), [markup.indexOf("Arial")]);
  const rule = "<style>\n.a { font-family: Consolas; }\n</style>";
  assert.deepEqual(await offsetsOf({ text: rule }), [rule.indexOf("Consolas")]);
  const sheet = await writeProjectFile({
    project: projects.dependent,
    name: "app.css",
    content: ""
  });
  const css = ".a { font-family: Consolas; color: red; }\n";
  assert.deepEqual(
    await offsetsOf({
      text: css,
      path: sheet
    }),
    [css.indexOf("Consolas")]
  );
});

test("a glyph a TypeScript file gives to a GlyphInput gets its icon, and a plain string gets none", async () => {
  const file = await writeProjectFile({
    project: projects.dependent,
    name: "icons.ts",
    content: ""
  });
  const text = 'import type { GlyphInput } from "winui-svelte/components";\nexport const icon: GlyphInput = "Save";\nexport const plain = "Save";\n';
  assert.deepEqual(
    await offsetsOf({
      text,
      path: file
    }),
    [text.indexOf('"Save"') + 1]
  );
});
