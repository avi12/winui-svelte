import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// Each editor's plugin only wires the shared composers to its own API: the page of a symbol is composed once, here.
const IDE_FOLDER = path.resolve(import.meta.dirname, "../../..");
const ADAPTERS = [
  {
    file: "webstorm-svelte/src/documentation/winui-docs.ts",
    composers: ["cssPropertyDocs", "styleKeyResolverOf", "markupResolver", "enumMemberResolver", "propTypeDocs"]
  },
  {
    file: "vscode/entrypoints/symbol-docs.ts",
    composers: ["winuiSymbolTable"]
  }
];

test("both editors' documentation adapters call the shared composers and compose no page of their own", () => {
  for (const { file, composers } of ADAPTERS) {
    const source = readFileSync(path.join(IDE_FOLDER, file), "utf8");
    for (const composer of composers) {
      assert.ok(source.includes(`${composer}(`) || source.includes(`${composer},`) || source.includes(`${composer} `), `${file} calls ${composer}`);
    }

    assert.doesNotMatch(source, /description:/u, `${file} writes a description of its own`);
    assert.doesNotMatch(source, /learn\.microsoft\.com/u, `${file} writes a link of its own`);
  }
});

test("no editor plugin holds an SVG drawing: each is composed in the shared module", () => {
  for (const folder of ["webstorm-svelte/src", "vscode/utils"]) {
    const files = readdirSync(path.join(IDE_FOLDER, folder), {
       recursive: true,
       encoding: "utf8" 
    })
      .filter(file => file.endsWith(".ts") && !file.endsWith(".test.ts"));
    const drawers = files.filter(file => /<svg xmlns|<path d=/u.test(readFileSync(path.join(IDE_FOLDER, folder, file), "utf8")));
    assert.deepEqual(drawers, [], `${folder} draws`);
  }
});
