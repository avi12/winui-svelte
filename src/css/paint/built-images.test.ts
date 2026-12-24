import { imagesOfSheet } from "./built-images.ts";
import { compileSheetModule } from "#src/css/runtime/sheets/sheet-module.js";
import { loadWinuiCatalogue } from "#src/css/translate/engine/catalogue.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const resources = loadWinuiCatalogue();

function codeFor(css: string) {
  return compileSheetModule({
    filename: "C:/app/ui/card.svelte",
    source: `<border class="card"></border>\n<style>\n.card { ${css} }\n</style>\n`,
    sheetId: "ui/card.svelte",
    resources,
    runtimeModule: "winui-svelte/css"
  })?.code ?? "";
}

test("a sheet that names a file tells the window where it is", () => {
  const code = codeFor("background: url(./img/photo.jpg) center / cover");
  assert.match(code, /import \{ backgroundGroups as (\w+) \} from "winui-svelte\/css\/background"/u);
  assert.match(code, /\(\{ base: import\.meta\.url, sheet: "ui\/card\.svelte" \}\)\)/u);
  assert.doesNotMatch(code, /css\/background-layers/u);
});

test("a sheet brings the painter only where no brush draws its background", () => {
  assert.match(codeFor("background-image: url(tile.png)"), /import \{ backgroundLayerGroups as \w+ \} from "winui-svelte\/css\/background-layers"/u);
  assert.doesNotMatch(codeFor("background-image: linear-gradient(red, blue)"), /css\/background/u);
});

test("a build finds the files of a sheet, but not an address on the web", () => {
  const code = codeFor("background: url(./img/photo.jpg) center / cover, url(https://example.com/a.png)");
  const images = imagesOfSheet({
    code,
    root: "C:/app",
    exists: () => true
  });
  assert.deepEqual(images.map(({ fileName, file }) => [fileName, file.replaceAll("\\", "/")]), [["photo.jpg", "C:/app/ui/img/photo.jpg"]]);
  const dense = codeFor("background-image: image-set(\"a.png\" 1x, \"b.png\" 2x)");
  assert.deepEqual(
    imagesOfSheet({
    code: dense,
    root: "C:/app",
    exists: () => true
  }).map(({ fileName }) => fileName), ["b.png"]
  );
  assert.deepEqual(
    imagesOfSheet({
    code,
    root: "C:/app",
    exists: () => false
  }), []
  );
});
