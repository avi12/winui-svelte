import { externalVersions } from "./external-versions.ts";
import { EXTERNAL_VERSION_QUERY } from "./events.ts";
import { removeFolder } from "#test/support/remove-folder.ts";
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

// The files Node loads itself are versioned by their folder's newest write.

const BRIEF_MILLISECONDS = 300;
const LATER_MILLISECONDS = 1100;

test("a file Node loads keeps its url until its folder changes, and a server that takes over knows what was first served", async () => {
  const folder = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-externals-")));
  const file = path.join(folder, "addon.js");
  writeFileSync(file, "export const a = 1;\n");
  const url = pathToFileURL(file).href;
  const first = externalVersions(() => undefined);
  try {
    assert.equal(first.versioned(url), url);
    await sleep(LATER_MILLISECONDS);
    writeFileSync(file, "export const a = 2;\n");
    await sleep(BRIEF_MILLISECONDS);
    const changed = first.versioned(url);
    assert.ok(changed.startsWith(`${url}?${EXTERNAL_VERSION_QUERY}=`));

    const second = externalVersions(() => undefined);
    second.restore(first.snapshot());
    assert.equal(second.versioned(url), changed);
    // Without what the first server knew, the changed file would count as the first one
    const unaware = externalVersions(() => undefined);
    assert.equal(unaware.versioned(url), url);
    second.close();
    unaware.close();
  } finally {
    first.close();
    await removeFolder(folder);
  }
});
