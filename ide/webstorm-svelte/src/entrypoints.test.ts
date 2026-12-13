import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { after, test } from "node:test";

import { runProvider } from "intellij-svelte/testing";

import { surround as componentsSurround } from "#entrypoints/components.surround.ts";
import { diagnostics as winuiName } from "#entrypoints/winui-name-keywords.diagnostics.ts";
import { diagnostics as cssCounterpart } from "#entrypoints/css-counterpart.diagnostics.ts";
import { completion as classCompletion } from "#entrypoints/component-classes.completion.ts";
import { references as classReferences } from "#entrypoints/component-classes.references.ts";
import { hover as cssHover } from "#entrypoints/css-previews.hover.ts";
import { inlays as cssInlays } from "#entrypoints/css-previews.inlays.ts";
import { diagnostics as missingPicture } from "#entrypoints/missing-picture.diagnostics.ts";
import { completion as pictureCompletion } from "#entrypoints/pictures.completion.ts";
import { hover as pictureHover } from "#entrypoints/pictures.hover.ts";
import { inlays as pictureInlays } from "#entrypoints/pictures.inlays.ts";
import { completion as resourceCompletion } from "#entrypoints/resources.completion.ts";
import { hover as resourceHover } from "#entrypoints/resources.hover.ts";
import { completion as spotCompletion } from "#entrypoints/spots.completion.ts";
import { hover as spotHover } from "#entrypoints/spots.hover.ts";
import { inlays as spotInlays } from "#entrypoints/spots.inlays.ts";
import { completion as valueCompletion } from "#entrypoints/values.completion.ts";
import { hover as valueHover } from "#entrypoints/values.hover.ts";
import { inlays as valueInlays } from "#entrypoints/values.inlays.ts";
import { resourceMarkers } from "#src/gutter/resource-markers.ts";
import { settings } from "#src/settings/settings-store.ts";
import { pngBytes } from "#src/testing/png.ts";
import { createProjects, documentOf, withCaret, writeProjectFile } from "#src/testing/projects.ts";

const GREY = "#808080";
const THEME_COLORS = {
  background: GREY,
  foreground: GREY,
  selection: GREY,
  caret: GREY,
  accent: GREY,
  border: GREY,
  error: GREY,
  warning: GREY,
  info: GREY,
  link: GREY,
  lineNumber: GREY,
  gutterBackground: GREY
};
const GLYPH_PNG = "iVBORw0KGgoAAAAN";

const THEME_ANSWERS = {
  readThemeColors: () => THEME_COLORS,
  readImage: () => ({
    image: {
       png: GLYPH_PNG 
    },
    width: 64,
    height: 64
  })
};


// The entrypoints are the files the IDE host asks; each is called here as the host calls it, with a document, so the
// wiring (the file patterns, the settings read, the provider's answer) is what is under test, not a helper

const projects = await createProjects();
after(() => projects.remove());
const APP = await writeProjectFile({
  project: projects.dependent,
  name: "App.svelte",
  content: ""
});
const PICTURE = (
  await writeProjectFile({
    project: projects.dependent,
    name: "tray.png",
    content: pngBytes({
      width: 4,
      height: 4
    })
  })
).replaceAll("\\", "/");

function document(text: string) {
  return documentOf({
    path: APP,
    text
  });
}

function caretDocument(marked: string) {
  const { text, offset } = withCaret(marked);
  return {
    ...document(text),
    offset
  };
}

test("the CSS counterpart inspection keeps the short name the Kotlin plugin gave it", () => {
  assert.equal(cssCounterpart.shortName, "WinuiPropCssCounterpart");
  assert.equal(cssCounterpart.level, "information");
  assert.deepEqual(cssCounterpart.filePatterns, ["*.svelte"]);
});

test("the CSS counterpart inspection answers for a Svelte file with the default destination", async () => {
  const found = await runProvider({
    answers: THEME_ANSWERS,
    kind: "diagnostics",
    provider: cssCounterpart,
    document: document('<TextBlock visibility="Collapsed" />')
  });
  assert.equal(found.length, 1);
  assert.equal(found[0]?.fixes?.[0]?.title, "Move to <style> as display: none");
});

test("a WinUI name written as a CSS value is an error with a fix to each keyword", async () => {
  const found = await runProvider({
    answers: THEME_ANSWERS,
    kind: "diagnostics",
    provider: winuiName,
    document: document("<style>\n.a { cursor: SizeAll; }\n</style>")
  });
  assert.equal(found.length, 1);
  assert.deepEqual(found[0]?.fixes?.map(fix => fix.title).toSorted(), ["Write `all-scroll`", "Write `move`"]);
});

test("the missing picture inspection is a warning that covers scripts too", async () => {
  assert.equal(missingPicture.shortName, "WinuiMissingPicture");
  assert.equal(missingPicture.level, "warning");
  assert.deepEqual(missingPicture.filePatterns, ["*.{svelte,ts,js}"]);
  const found = await runProvider({
    answers: THEME_ANSWERS,
    kind: "diagnostics",
    provider: missingPicture,
    document: document('<TrayMenuItem id="a" label="A" icon="gone.png" />')
  });
  assert.deepEqual(
    found.map(problem => problem.message),
    ["Picture file not found: gone.png"]
  );
});

test("the inlay providers answer with pictures, falling back to a neutral color when the IDE cannot say the theme", async () => {
  const glyphs = await runProvider({
    answers: THEME_ANSWERS,
    kind: "inlays",
    provider: spotInlays,
    document: document('<FontIcon glyph="Save" />')
  });
  assert.equal(glyphs.length, 1);
  assert.equal(glyphs[0] !== undefined && glyphs[0].image !== undefined && "glyph" in glyphs[0].image && glyphs[0].image.glyph.color === "#808080", true);
  const css = await runProvider({
    answers: THEME_ANSWERS,
    kind: "inlays",
    provider: cssInlays,
    document: document("<style>.a { background-image: linear-gradient(red, blue) }</style>")
  });
  assert.equal(css.length, 1);
  const pictures = await runProvider({
    answers: THEME_ANSWERS,
    kind: "inlays",
    provider: pictureInlays,
    document: document(`<TrayMenuItem id="a" label="A" icon="${PICTURE}" />`)
  });
  assert.equal(pictures.length, 1);
});

test("the completion providers answer at the caret", async () => {
  const glyphs = await runProvider({
    answers: THEME_ANSWERS,
    kind: "completion",
    provider: spotCompletion,
    document: caretDocument('<FontIcon glyph="|" />')
  });
  assert.equal(glyphs.items.length > 1000, true);
  const files = await runProvider({
    answers: THEME_ANSWERS,
    kind: "completion",
    provider: pictureCompletion,
    document: caretDocument('<TrayMenuItem id="a" label="A" icon="|" />')
  });
  assert.equal(
    files.items.some(item => item.label === "./tray.png"),
    true
  );
  const resources = await runProvider({
    answers: THEME_ANSWERS,
    kind: "completion",
    provider: resourceCompletion,
    document: caretDocument("<style>.a { color: var(--|) }</style>")
  });
  assert.equal(
    resources.items.some(item => item.label === "--card-background-fill-color-default"),
    true
  );
  const classes = await runProvider({
    answers: THEME_ANSWERS,
 kind: "completion",
    provider: classCompletion,
    document:
    caretDocument('<TextBlock class={["|"]} />\n<style>\n  .note {}\n</style>')
   });
  assert.deepEqual(
    classes.items.map(item => item.label),
    ["note"]
  );
});

test("the hover providers answer under the pointer", async () => {
  const glyph = '<FontIcon glyph="Save" />';
  const found = await runProvider({
    answers: THEME_ANSWERS,
 kind: "hover",
    provider: spotHover,
    document: {
    ...document(glyph),
    offset: glyph.indexOf("Save") + 1
  }
});
  assert.equal(found?.html.includes("<b>Save</b>"), true);
  assert.equal(found?.html.includes(`<img src="data:image/png;base64,${GLYPH_PNG}"`), true);
  const padding = "<style>.a { padding: 8px 12px }</style>";
  const box = await runProvider({
    answers: THEME_ANSWERS,
 kind: "hover",
    provider: cssHover,
    document: {
    ...document(padding),
    offset: padding.indexOf("8px") + 1
  }
});
  assert.equal(box?.html.includes("padding"), true);
  const picture = `<TrayMenuItem id="a" label="A" icon="${PICTURE}" />`;
  const shown = await runProvider({
    answers: THEME_ANSWERS,
 kind: "hover",
    provider: pictureHover,
    document: {
    ...document(picture),
    offset: picture.indexOf(PICTURE) + 1
  }
});
  assert.equal(shown?.html.includes("4 x 4 px"), true);
  const variable = "<style>.a { color: var(--card-background-fill-color-default) }</style>";
  const resource = await runProvider({
    answers: THEME_ANSWERS,
 kind: "hover",
    provider: resourceHover,
    document: {
    ...document(variable),
    offset: variable.indexOf("--card") + 3
  }
});
  assert.equal(resource?.html.includes("CardBackgroundFillColorDefault"), true);
});

test("the references provider links a class of a component to its rule", async () => {
  const text = '<TextBlock class={["note"]} />\n<style>\n  .note {}\n</style>';
  const found = await runProvider({
    answers: THEME_ANSWERS,
    kind: "references",
    provider: classReferences,
    document: document(text)
  });
  assert.equal(found.length, 1);
  assert.equal(found[0]?.target.path, APP);
});

test("surround offers the components the installed library exports, only in a project that depends on it", async () => {
  const library = path.join(projects.dependent, "node_modules", "winui-svelte", "dist", "components");
  await mkdir(library, { recursive: true });
  await writeFile(path.join(library, "index.d.ts"), 'export { default as Button } from "./Button.svelte";\n');
  const input = {
    context: {
      selection: "hi"
    },
    range: {
      start: 0,
      end: 2
    }
  };
  const inDependent = await componentsSurround.components?.(
    {
      ...document("hi"),
      offset: 2
    },
    input
  );
  assert.deepEqual(inDependent, [
    {
      name: "Button",
      import: {
        from: "winui-svelte/components"
      }
    }
  ]);
  const other = await writeProjectFile({
    project: projects.unrelated,
    name: "Other.svelte",
    content: ""
  });
  const inUnrelated = await componentsSurround.components?.(
    {
      ...documentOf({
        path: other,
        text: "hi"
      }),
      offset: 2
    },
    input
  );
  assert.deepEqual(inUnrelated, []);
  assert.deepEqual(componentsSurround.languages, ["SvelteHTML"]);
});

test("a prop whose type looks like something gets its picture in an inlay, a popup and the completion rows", async () => {
  const markup = '<Border horizontalAlignment="Left" />';
  const inlays = await runProvider({
    answers: THEME_ANSWERS,
    kind: "inlays",
    provider: valueInlays,
    document: document(markup)
  });
  assert.equal(inlays.length, 1);
  const popup = await runProvider({
    answers: THEME_ANSWERS,
    kind: "hover",
    provider: valueHover,
    document: {
      ...document(markup),
      offset: markup.indexOf("Left") + 1
    }
  });
  assert.equal(popup?.html.includes(`<img src="data:image/png;base64,${GLYPH_PNG}"`), true);
  assert.match(popup?.html ?? "", /<a href="https:\/\/learn\.microsoft\.com\/[^"]*horizontalalignment">HorizontalAlignment<\/a>/u);
  // The prop's page belongs to the prop section of the same popup, so the value section leaves it out
  assert.equal(popup?.html.includes("frameworkelement.horizontalalignment"), false);
  const rows = await runProvider({
    answers: THEME_ANSWERS,
    kind: "completion",
    provider: valueCompletion,
    document: caretDocument('<Border horizontalAlignment="|" />')
  });
  assert.deepEqual(rows.items.map(item => item.label), ["Left", "Center", "Right", "Stretch"]);
  assert.equal(rows.items.every(item => item.enrich === true && (item.image !== undefined || item.imageId !== undefined)), true);
});

test("a cursor keyword in a style block of a Svelte file gets its cursor picture with the default settings", async () => {
  const markup = "<style>\n  .theme-row-grip {\n    cursor: move;\n  }\n</style>\n";
  const inlays = await runProvider({
    answers: THEME_ANSWERS,
    kind: "inlays",
    provider: cssInlays,
    document: document(markup)
  });
  const [inlay] = inlays;
  assert.equal(inlays.length, 1);
  assert.equal(inlay?.offset, markup.indexOf("move"));
  assert.equal(inlay?.image !== undefined && "svg" in inlay.image && inlay.image.svg.startsWith("<svg "), true);
});

test("a WinUI color resource in a style block gets its light and dark swatch in the gutter only, never inline", async () => {
  const markup = "<style>\n  .badge {\n    color: var(--text-fill-color-primary);\n    gap: var(--app-own-gap);\n  }\n</style>\n";
  const inlays = await Promise.all(
    [cssInlays, spotInlays, valueInlays].map(provider =>
      runProvider({
        answers: THEME_ANSWERS,
        kind: "inlays",
        provider,
        document: document(markup)
      })
    )
  );
  assert.deepEqual(inlays.flat(), []);
  // runProvider has no markers kind yet, so the gutter is asked directly, with the default settings
  const markers = resourceMarkers({
    text: markup,
    isEnabled: settings.get().isResourceHintsEnabled
  });
  assert.equal(markers.length, 1);
  const [marker] = markers;
  assert.equal(marker?.offset, markup.indexOf("var(--text-fill-color-primary)"));
  const svg = marker?.icon.svg ?? "";
  assert.equal(svg.includes('fill="#000000" fill-opacity="0.89"'), true);
  assert.equal(svg.includes('fill="#ffffff"'), true);
});
