import { buildTray } from "#src/vite/entrypoints/tray/build-tray.js";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// The tray of an app is bundled apart from its windows, from TypeScript or from markup.

const TRAY = `<script module>
  import tip from "./tip.txt" with { type: "text" };
  import { TrayMenu, TrayMenuItem } from "winui-svelte/tray/menu/svelte";
  export const options = { icon: "./app.ico", guid: "2b6a3f0e-6f1c-4b8e-9d1a-0c7f5f3e2a11" };
  using started = open("module");
  function go() { using clicked = open(tip); }
</script>

<TrayMenu><TrayMenuItem text="Go" onclick={go} /></TrayMenu>
`;

test("a tray's bundle holds the text it imports, and disposes what its module opened", async () => {
  const parent = path.join(import.meta.dirname, "..", "..", "..", ".verify");
  mkdirSync(parent, { recursive: true });
  const root = mkdtempSync(path.join(parent, "tray-bundle-"));
  try {
    for (const [name, text] of Object.entries({
      "app.ico": "",
      "tip.txt": "a tip from a file",
      "tray.svelte": TRAY
    })) {
      writeFileSync(path.join(root, name), text);
    }

    const outDirectory = path.join(root, "out");
    await buildTray({
      root,
      file: path.join(root, "tray.svelte"),
      outDirectory,
      isFirst: true,
      isMinified: false
    });
    const bundle = readFileSync(path.join(outDirectory, "tray.js"), "utf8");
    assert.match(bundle, /"a tip from a file"/u);
    assert.match(bundle, /using clicked = open\(/u);
    assert.match(bundle, /__winuiUsing\.dispose\(\)/u);
  } finally {
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});
