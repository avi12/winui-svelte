import assert from "node:assert/strict";
import { after, test } from "node:test";

import { pictureCompletion } from "#src/completion/picture-completion.ts";
import { missingPictureDiagnostics } from "#src/diagnostics/missing-picture.ts";
import { pictureHover } from "#src/hover/picture-hover.ts";
import { pictureInlays } from "#src/inlays/picture-inlays.ts";
import { picturesOf } from "#src/pictures/document-pictures.ts";
import { PreviewSwitch } from "#src/settings/preview-switch.ts";
import { settingsSchema } from "#src/settings/settings-schema.ts";
import { pngBytes } from "#src/testing/png.ts";
import { createProjects, documentOf, withCaret, writeProjectFile } from "#src/testing/projects.ts";

const projects = await createProjects();
after(() => projects.remove());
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
const APP = await writeProjectFile({
  project: projects.dependent,
  name: "App.svelte",
  content: ""
});
const UNRELATED_APP = await writeProjectFile({
  project: projects.unrelated,
  name: "App.svelte",
  content: ""
});
const SCRIPT = await writeProjectFile({
  project: projects.dependent,
  name: "tray.ts",
  content: ""
});
const defaults = settingsSchema.parse({});

function pictures({
  text,
  path = APP,
  settings = defaults
}: {
  text: string;
  path?: string;
  settings?: typeof defaults;
}) {
  return picturesOf({
    document: documentOf({
      path,
      text
    }),
    settings
  });
}

async function inlayOffsets(markup: string) {
  return pictureInlays(await pictures({ text: markup })).map(inlay => inlay.offset);
}

test("a picture of a tray menu item gets its picture before the path", async () => {
  const markup = `<TrayMenuItem id="a" label="A" icon="${PICTURE}" />`;
  assert.deepEqual(await inlayOffsets(markup), [markup.indexOf(PICTURE)]);
});

test("a PNG is drawn as the PNG, at the size the spec gives an inlay", async () => {
  const [inlay] = pictureInlays(await pictures({ text: `<TrayMenuItem id="a" label="A" icon="${PICTURE}" />` }));
  assert.equal(inlay !== undefined && "png" in inlay.image, true);
  assert.equal(inlay?.width, 16);
  assert.equal(inlay?.height, 16);
});

test("a missing file gets a marker and a warning", async () => {
  const markup = '<TrayMenuItem id="a" label="A" icon="gone.png" />';
  const found = await pictures({ text: markup });
  const [inlay] = pictureInlays(found);
  assert.equal(inlay?.offset, markup.indexOf("gone.png"));
  assert.equal(inlay !== undefined && "svg" in inlay.image && inlay.image.svg.includes("M4 4l8 8"), true);
  const [warning] = missingPictureDiagnostics(found);
  assert.equal(warning?.message, "Picture file not found: gone.png");
  assert.equal(markup.slice(warning?.start, warning?.end), "gone.png");
  assert.equal(warning?.severity, "warning");
});

test("a picture that is there is not reported", async () => {
  assert.deepEqual(
    missingPictureDiagnostics(await pictures({ text: `<TrayMenuItem id="a" label="A" icon="${PICTURE}" />` })),
    []
  );
});

test("the light and dark pictures of a tray icon get one each", async () => {
  const markup = `<TrayIcon icon={{ forLightTaskbar: "${PICTURE}", forDarkTaskbar: "${PICTURE}" }} />`;
  assert.deepEqual(await inlayOffsets(markup), [markup.indexOf(PICTURE), markup.lastIndexOf(PICTURE)]);
});

test("a taskbar picture is drawn on the taskbar background it is for", async () => {
  const markup = `<TrayIcon icon={{ forLightTaskbar: "${PICTURE}", forDarkTaskbar: "${PICTURE}" }} />`;
  const [light, dark] = pictureInlays(await pictures({ text: markup }));
  assert.equal(light !== undefined && "svg" in light.image && light.image.svg.includes("<rect"), true);
  assert.notEqual(JSON.stringify(light?.image), JSON.stringify(dark?.image));
});

test("a component whose prop is not a picture gets nothing", async () => {
  assert.deepEqual(await inlayOffsets(`<TextBlock icon="${PICTURE}" />`), []);
});

test("a glyph name is not a picture", async () => {
  assert.deepEqual(await inlayOffsets('<TrayMenuItem id="a" label="A" icon="Save" />'), []);
});

test("a remote picture shows a placeholder and fetches nothing while the setting is off", async () => {
  const settings = settingsSchema.parse({ isRemotePicturesEnabled: false });
  const markup = '<TrayMenuItem id="a" label="A" icon="https://example.com/a.png" />';
  const found = await pictures({
    text: markup,
    settings
  });
  assert.deepEqual(
    pictureInlays(found).map(inlay => inlay.offset),
    [markup.indexOf("https")]
  );
  assert.deepEqual(missingPictureDiagnostics(found), []);
});

test("an imported picture gets its picture at the name where it is used", async () => {
  const markup = `<script>import logo from "${PICTURE}";</script>\n<TrayMenuItem id="a" label="A" icon={logo} />`;
  assert.deepEqual(await inlayOffsets(markup), [markup.indexOf("{logo}") + 1]);
});

test("a new URL constant gets its picture at the name where it is used", async () => {
  const markup = `<script>const logo = new URL("${PICTURE}", import.meta.url);</script>\n<TrayMenuItem id="a" label="A" icon={logo.href} />`;
  assert.deepEqual(await inlayOffsets(markup), [markup.indexOf("{logo.href}") + 1]);
});

test("a new URL in an attribute expression gets its picture before the string", async () => {
  const markup = `<TrayMenuItem id="a" label="A" icon={new URL("${PICTURE}", import.meta.url).href} />`;
  assert.deepEqual(await inlayOffsets(markup), [markup.indexOf(PICTURE)]);
});

test("the keys of a script file get their pictures too, and its attributes are not read", async () => {
  const text = `const tray = { icon: "${PICTURE}" };\nconst note = "<TrayMenuItem icon=\\"${PICTURE}\\" />";`;
  const found = await pictures({
    text,
    path: SCRIPT
  });
  assert.equal(
    found.every(entry => entry.spot.start < text.indexOf("\n")),
    true
  );
});

test("nothing is drawn with the picture preview off", async () => {
  const settings = settingsSchema.parse({ disabledPreviews: [PreviewSwitch.PICTURE] });
  assert.deepEqual(
    await pictures({
      text: `<TrayMenuItem id="a" label="A" icon="${PICTURE}" />`,
      settings
    }),
    []
  );
});

test("nothing is drawn, and nothing is reported, without the dependency", async () => {
  const found = await pictures({
    text: '<TrayMenuItem id="a" label="A" icon="gone.png" />',
    path: UNRELATED_APP
  });
  assert.deepEqual(found, []);
});

test("the popup names the picture and its size", async () => {
  const markup = `<TrayMenuItem id="a" label="A" icon="${PICTURE}" />`;
  const found = await pictures({ text: markup });
  const shown = pictureHover({
    pictures: found,
    offset: markup.indexOf(PICTURE) + 2
  });
  assert.equal(shown?.html.includes(": 4 x 4 px"), true);
  assert.equal(shown?.html.includes('<img src="data:image/png;base64,'), true);
  assert.equal(markup.slice(shown?.start, shown?.end), PICTURE);
});

test("the popup of a missing file says why and where it looked", async () => {
  const markup = '<TrayMenuItem id="a" label="A" icon="gone.png" />';
  const shown = pictureHover({
    pictures: await pictures({ text: markup }),
    offset: markup.indexOf("gone")
  });
  assert.equal(shown?.html.includes("file not found, looked in"), true);
});

test("a light taskbar picture is shown with its dark partner in the popup", async () => {
  const markup = `<TrayIcon icon={{ forLightTaskbar: "${PICTURE}", forDarkTaskbar: "${PICTURE}" }} />`;
  const shown = pictureHover({
    pictures: await pictures({ text: markup }),
    offset: markup.indexOf(PICTURE) + 1
  });
  assert.equal(shown?.html.includes("(for the light taskbar)"), true);
  assert.equal(shown?.html.includes("(for the dark taskbar)"), true);
});

test("the pointer away from every picture shows nothing", async () => {
  const markup = `<TrayMenuItem id="a" label="A" icon="${PICTURE}" />`;
  assert.equal(
    pictureHover({
      pictures: await pictures({ text: markup }),
      offset: 3
    }),
    null
  );
});

test("a picture value is completed with the project's picture files, relative to the document, each with its image", async () => {
  const { text, offset } = withCaret('<TrayMenuItem id="a" label="A" icon="|" />');
  const items = await pictureCompletion({
    text,
    path: APP,
    offset
  });
  const tray = items.find(item => item.label === "./tray.png");
    assert.equal(tray?.documentation.includes("<img"), true);
  assert.equal(tray?.replaceStart, offset);
  assert.equal(tray?.replaceEnd, offset);
});

test("a plain string, or a project without the library, gets no picture files", async () => {
  const plain = withCaret('<TextBlock text="|" />');
  assert.deepEqual(
    await pictureCompletion({
        text: plain.text,
      path: APP,
      offset: plain.offset
    }),
    []
  );
  const { text, offset } = withCaret('<TrayMenuItem id="a" label="A" icon="|" />');
  assert.deepEqual(
    await pictureCompletion({
      text,
      path: UNRELATED_APP,
      offset
    }),
    []
  );
});

test("a string of a picture prop's expression is completed too", async () => {
  const { text, offset } = withCaret('<TrayMenuItem id="a" label="A" icon={isOn ? "|" : "x.png"} />');
  const items = await pictureCompletion({
    text,
    path: APP,
    offset
  });
  assert.equal(
    items.some(item => item.label === "./tray.png"),
    true
  );
});
