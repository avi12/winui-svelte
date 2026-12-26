import { externalFile, restore } from "./dependencies/served-packages.ts";
import { heldPackages } from "./dependencies/package-registry.ts";
import { externalVersions } from "./external-versions.ts";
import { urlVersions } from "./url-versions.ts";
import { removeFolder } from "#test/support/remove-folder.ts";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

// The url Node is given for a file it loads itself, once an install replaced the package the file is in.

const PACKED_TIME = new Date("1985-10-26T08:15:00Z");
// Longer than what is remembered of the disk
const LATER_MILLISECONDS = 1100;
const NOTHING_KNOWN = {
  apps: [],
  packages: [],
  handed: []
};
let app = "";
let externals: ReturnType<typeof externalVersions>;

function install({ name, version, files }: {
  readonly name: string;
  readonly version: string;
  readonly files: readonly string[];
}) {
  const folder = path.join(app, "node_modules", name);
  for (const [file, text] of [["package.json", JSON.stringify({
    name,
    version
  })] as const, ...files.map(file => [file, version] as const)]) {
    const place = path.join(folder, file);
    mkdirSync(path.dirname(place), { recursive: true });
    writeFileSync(place, text);
    // npm packs every file with one time
    utimesSync(place, PACKED_TIME, PACKED_TIME);
  }

  return folder;
}

function urlOf(file: string) {
  return urlVersions({
    externals,
    isNative: () => false
  })(pathToFileURL(externalFile(file)).href);
}

beforeEach(() => {
  app = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-urls-")));
  restore(NOTHING_KNOWN);
  externals = externalVersions(() => undefined);
});

afterEach(async () => {
  externals.close();
  restore(NOTHING_KNOWN);
  await removeFolder(app);
});

async function urlsAround({ name, files, file }: {
  readonly name: string;
  readonly files: readonly string[];
  readonly file: string;
}) {
  const place = path.join(
                  install({
    name,
    version: "1.0.0",
    files
  }), file
                );
  const before = urlOf(place);
  install({
    name,
    version: "2.0.0",
    files
  });
  await sleep(LATER_MILLISECONDS);
  return {
    before,
    after: urlOf(place)
  };
}

test("another version is loaded anew though its files carry the same times", async () => {
  const { before, after } = await urlsAround({
    name: "plain",
    files: ["index.js"],
    file: "index.js"
  });
  assert.notEqual(after, before);
  assert.ok(after.startsWith(`${before}?`));
});

test("a package with a native addon keeps its url, and is told of as held", async () => {
  const { before, after } = await urlsAround({
    name: "native",
    files: ["index.js", "prebuilt/addon.node"],
    file: "index.js"
  });
  assert.equal(after, before);
  assert.deepEqual(heldPackages(), [
    {
      name: "native",
      running: "1.0.0",
      installed: "2.0.0"
    }
  ]);
});

test("a class of the bindings keeps its url, and an import site of them gets a new one", async () => {
  const files = ["dist/bindings/Button.js", "dist/winui.js"];
  const [binding, site] = await Promise.all(
                                  files.map(file => urlsAround({
    name: "winui-svelte",
    files,
    file
  }))
                                );
  assert.equal(binding?.after, binding?.before);
  assert.notEqual(site?.after, site?.before);
});
