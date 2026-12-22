import { IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { backgroundEnvironment } from "#src/window/events/background-mode.js";
import { LINKED_PACKAGE_FILES, LIVE_APP_FILES, LIVE_DEP_INDEX, PACKAGE_JSON } from "#test/support/live-app.ts";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, globSync, mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// One `startDev` process, edited kind by kind: each edit has to show in the
// open window while the process and its kept state stay the same.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..");
const TIMEOUT_MILLISECONDS = 300_000;
const EDIT_TIMEOUT_MILLISECONDS = 30_000;
const POLL_MILLISECONDS = 100;

test("every kind of change applies to the running app", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async context => {
  mkdirSync(path.join(PACKAGE_ROOT, ".verify"), { recursive: true });
  const root = mkdtempSync(path.join(PACKAGE_ROOT, ".verify", "live-"));
  function write({ file, text }: {
    file: string;
    text: string;
  }) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  }

  for (const [file, text] of Object.entries(LIVE_APP_FILES)) {
    write({
      file,
      text
    });
  }

  const [addon] = globSync("barcode-native/*.node", { cwd: PACKAGE_ROOT });
  assert.ok(addon, "no native module to stand in for the app's own");
  copyFileSync(path.join(PACKAGE_ROOT, addon), path.join(root, "native", "addon.node"));

  // The app's own package.json hides this repository's, so the app installs it as any app does.
  const installed = path.join(root, "node_modules", "winui-svelte");
  symlinkSync(PACKAGE_ROOT, installed, "junction");
  const linkedRoot = `${root}-linked`;
  for (const [file, text] of Object.entries(LINKED_PACKAGE_FILES)) {
    mkdirSync(path.dirname(path.join(linkedRoot, file)), { recursive: true });
    writeFileSync(path.join(linkedRoot, file), text);
  }

  const linkedInstalled = path.join(root, "node_modules", "linked-lib");
  symlinkSync(linkedRoot, linkedInstalled, "junction");

  const child = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", path.join(root, "main.ts")], {
    cwd: root,
    env: backgroundEnvironment(),
    stdio: ["ignore", "pipe", "pipe"]
  });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", chunk => {
      output += String(chunk);
    });
  }

  async function shows(expected: RegExp) {
    const deadline = Date.now() + EDIT_TIMEOUT_MILLISECONDS;
    while (!expected.test(output) && child.exitCode === null && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, POLL_MILLISECONDS));
    }

    if (!expected.test(output)) {
      writeFileSync(path.join(PACKAGE_ROOT, ".verify", `live-out-${Date.now()}.txt`), output);
    }

    assert.match(output.slice(-3000), expected);
    assert.equal(child.exitCode, null, "the process ended");
  }

  try {
    await shows(/probe .*"svelte":"one"/u);
    const token = /"token":([\d.]+)/u.exec(output)?.[1];
    assert.ok(token);

    async function edit({ kind, file, text, expected }: {
      kind: string;
      file: string;
      text: string;
      expected: RegExp;
    }) {
      await context.test(kind, async () => {
        output = "";
        write({
          file,
          text
        });
        await shows(expected);
        const tokens = [...output.matchAll(/"token":([\d.]+)/gu)].map(match => match[1]);
        assert.deepEqual(tokens.filter(seen => seen !== token), [], "the kept state was lost");
      });
    }

    function changed({ file, from, to }: {
      file: string;
      from: string;
      to: string;
    }) {
      const text = LIVE_APP_FILES[file] ?? "";
      assert.ok(text.includes(from), `${file} has no ${from}`);
      return {
        file,
        text: text.replace(from, to)
      };
    }

    await edit({
      kind: "Svelte component",
      ...changed({
         file: "App.svelte",
         from: "\"one\"",
         to: "\"two\"" 
      }),
      expected: /"svelte":"two"/u
    });
    await edit({
      kind: "TypeScript module",
      ...changed({
         file: "label.ts",
         from: "ts1",
         to: "ts2" 
      }),
      expected: /"ts":"ts2"/u
    });
    await edit({
      kind: "runes module",
      ...changed({
         file: "store.svelte.ts",
         from: "rune1",
         to: "rune2" 
      }),
      expected: /"rune":"rune2"/u
    });
    await edit({
      kind: "CSS file",
      ...changed({
         file: "theme.css",
         from: "12px",
         to: "14px" 
      }),
      expected: /theme\.css|hot updated/u
    });
    await edit({
      kind: "asset",
      file: "logo.svg",
      text: LIVE_APP_FILES["logo.svg"]?.replace("8", "9") ?? "",
      expected: /logo\.svg changed: [1-9]\d* image/u
    });
    await edit({
      kind: "env file",
      file: ".env",
      text: "VITE_WORD=env2\n",
      expected: /"env":"env2"/u
    });
    await edit({
      kind: "Vite config",
      ...changed({
         file: "vite.config.ts",
         from: "config1",
         to: "config2" 
      }),
      expected: /"config":"config2"/u
    });
    await edit({
      kind: "external module (bindings, native loader)",
      ...changed({
         file: "native/index.cjs",
         from: "native1",
         to: "native2" 
      }),
      expected: /"native":"native2"/u
    });
    await context.test("native binary can be rebuilt while loaded", () => {
      copyFileSync(path.join(PACKAGE_ROOT, addon), path.join(root, "native", "addon.node"));
    });
    await context.test("dependency", async () => {
      output = "";
      write({
        file: "node_modules/live-dep/index.js",
        text: LIVE_DEP_INDEX.replace("dep1", "dep2")
      });
      write({
        file: "package.json",
        text: PACKAGE_JSON.replace("1.0.0", "2.0.0")
      });
      await shows(/"dep":"dep2"/u);
    });
    await context.test("linked package's own source", async () => {
      output = "";
      writeFileSync(path.join(linkedRoot, "src", "index.ts"), LINKED_PACKAGE_FILES["src/index.ts"]?.replace("linked1", "linked2") ?? "");
      await shows(/"linked":"linked2"/u);
    });
    await context.test("dependency installed again in a store it is linked from", async () => {
      const copy = [...output.matchAll(/"copy":([\d.]+)/gu)].at(-1)?.[1];
      assert.ok(copy);
      const installed = path.join(root, "node_modules", "live-dep");
      const stored = path.join(root, "node_modules", ".bun", "live-dep@1.0.0", "node_modules", "live-dep");
      mkdirSync(path.dirname(stored), { recursive: true });
      renameSync(installed, stored);
      symlinkSync(stored, installed, "junction");
      write({
        file: "bun.lock",
        text: "{}\n"
      });
      output = "";
      write(
        changed({
        file: "App.svelte",
        from: "const svelte = \"one\"",
        to: "const svelte = \"moved\""
      })
      );
      await shows(/"svelte":"moved"/u);
      const copies = new Set([...output.matchAll(/"copy":([\d.]+)/gu)].map(match => match[1]));
      assert.deepEqual([...copies], [copy], "the dependency was evaluated again, a second copy");
    });
    await edit({
      kind: "host entry's own module",
      ...changed({
         file: "host-options.ts",
         from: "host1",
         to: "host2" 
      }),
      expected: /"host":"host2"/u
    });
    await edit({
      kind: "host entry",
      ...changed({
         file: "main.ts",
         from: "entry1",
         to: "entry2" 
      }),
      expected: /"entry":"entry2"/u
    });
  } finally {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"]);
    // The link first, so removing the app can never follow it into the repository.
    unlinkSync(installed);
    unlinkSync(linkedInstalled);
    rmSync(linkedRoot, {
      recursive: true,
      force: true
    });
    rmSync(root, {
      recursive: true,
      force: true,
      maxRetries: 5
    });
  }
});
