import { stampOfVersion, withQuery } from "./external-query.ts";
import { forgetCommonJs, installLiveNode } from "./node.ts";
import { isBun } from "#src/runtime/runtime-engine.js";
import { removeFolder } from "#test/support/remove-folder.ts";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

// What an installed package imports once another version of it is loaded: its own files and the packages an install replaced
// with it in their new version, and a package whose version is what it was, or that has a native addon, as Node holds it.

const OUTER = {
  "index.js": "import * as part from \"./part.js\";\nimport replaced from \"replaced\";\nimport kept from \"kept\";\nimport native from \"native\";\nexport const versions = [part.version, replaced.version, kept.version, native.version];\nexport { kept };\n"
};
const COMMON_JS = "module.exports = { version: require(\"./deep/part.js\") };\n";

test("a package loaded anew brings the packages replaced with it, and no other", { skip: isBun() && "Bun has no hook for an import" }, async () => {
  const app = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-superseded-")));
  function install({ name, version, files }: {
    readonly name: string;
    readonly version: string;
    readonly files: Readonly<Record<string, string>>;
  }) {
    for (const [file, text] of Object.entries({
      "package.json": JSON.stringify({
        name,
        version,
        type: name === "outer" ? "module" : "commonjs",
        main: "index.js"
      }),
      ...files
    })) {
      const place = path.join(app, "node_modules", name, file);
      mkdirSync(path.dirname(place), { recursive: true });
      writeFileSync(place, text);
    }
  }

  function installAll(version: string) {
    install({
      name: "outer",
      version,
      files: {
        ...OUTER,
        "part.js": `export const version = "${version}";\n`
      }
    });
    for (const name of ["replaced", "native"]) {
      install({
        name,
        version,
        files: {
          "index.js": COMMON_JS,
          "deep/part.js": `module.exports = "${version}";\n`,
          ...name === "native" && {
             "addon.node": "" 
          }
        }
      });
    }
  }

  try {
    installLiveNode();
    installAll("1.0.0");
    install({
      name: "kept",
      version: "1.0.0",
      files: {
        "index.js": COMMON_JS,
        "deep/part.js": "module.exports = \"1.0.0\";\n"
      }
    });
    const { href: url } = pathToFileURL(path.join(app, "node_modules", "outer", "index.js"));
    const first = await import(url);
    assert.deepEqual(first.versions, ["1.0.0", "1.0.0", "1.0.0", "1.0.0"]);

    installAll("2.0.0");
    const newer = withQuery({
      url,
      stamp: stampOfVersion("2.0.0")
    });
    forgetCommonJs(newer);
    const second = await import(newer);
    assert.deepEqual(second.versions, ["2.0.0", "2.0.0", "1.0.0", "1.0.0"]);
    assert.equal(second.kept, first.kept);
  } finally {
    await removeFolder(app);
  }
});
