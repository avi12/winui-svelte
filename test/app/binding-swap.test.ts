import { IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { backgroundEnvironment } from "#src/window/events/background-mode.js";
import { PACKAGE_JSON } from "#test/support/live-app.ts";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// A generated binding, edited far below the entry, runs in the control the open window already has: the window
// handle and the kept token stay, and the control is not made again.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..");
const URI_FILE = path.join("dist", "bindings", "windows", "foundation", "Uri.js");
const TIMEOUT_MILLISECONDS = 300_000;
const EDIT_TIMEOUT_MILLISECONDS = 30_000;
const POLL_MILLISECONDS = 100;

const APP_FILES: Record<string, string> = {
  "package.json": PACKAGE_JSON,
  "vite.config.ts": "import { winuiSvelte } from \"winui-svelte/vite\";\n\nexport default { plugins: [winuiSvelte()] };\n",
  "main.ts": `import { startDev } from "winui-svelte/dev";

process.exitCode = await startDev({
  root: import.meta.dirname,
  configFile: \`\${import.meta.dirname}/vite.config.ts\`,
  component: "/App.svelte",
  window: { title: "Bindings", isHidden: true, isBackground: true }
});
`,
  "App.svelte": `<script lang="ts">
  import { TextBlock } from "winui-svelte/components";
  import { Uri } from "winui-svelte/bindings/windows/foundation/Uri";

  const uri = new Uri("https://example.com/a");
  const token = Math.random();

  function probe() {
    console.log("probe", JSON.stringify({ token, host: uri.host }));
  }

  $effect(() => {
    probe();
    const timer = setInterval(probe, 200);
    return () => clearInterval(timer);
  });
</script>

<TextBlock text="bindings" />
`
};

test("a binding edited far below the entry runs in the open window's existing objects", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  mkdirSync(path.join(PACKAGE_ROOT, ".verify"), { recursive: true });
  const root = mkdtempSync(path.join(PACKAGE_ROOT, ".verify", "bindings-"));
  const packageCopy = `${root}-package`;
  // The package as an app links a checkout, with its own bindings to edit: the built one is never written
  cpSync(path.join(PACKAGE_ROOT, "dist"), path.join(packageCopy, "dist"), {
    recursive: true,
    filter: source => !source.endsWith(".d.ts")
  });
  cpSync(path.join(PACKAGE_ROOT, "package.json"), path.join(packageCopy, "package.json"));
  for (const [file, text] of Object.entries(APP_FILES)) {
    writeFileSync(path.join(root, file), text);
  }

  const installed = path.join(root, "node_modules", "winui-svelte");
  mkdirSync(path.dirname(installed), { recursive: true });
  symlinkSync(packageCopy, installed, "junction");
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

    assert.match(output.slice(-3000), expected);
  }

  try {
    await shows(/"host":"example\.com"/u);
    const token = /"token":([\d.]+)/u.exec(output)?.[1];
    assert.ok(token);
    output = "";
    const file = path.join(packageCopy, URI_FILE);
    const source = readFileSync(file, "utf8");
    assert.ok(source.includes("get host()"));
    writeFileSync(file, source.replace("get host() {", "get host() {\n        return 'edited.test';"));
    await shows(/"host":"edited\.test"/u);
    const tokens = [...output.matchAll(/"token":([\d.]+)/gu)].map(match => match[1]);
    assert.deepEqual(tokens.filter(seen => seen !== token), [], "the control was made again");
  } finally {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"]);
    unlinkSync(installed);
    rmSync(packageCopy, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 500
    });
    rmSync(root, {
      recursive: true,
      force: true,
      maxRetries: 5
    });
  }
});
