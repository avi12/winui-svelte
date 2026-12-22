import { IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { backgroundEnvironment } from "#src/window/events/background-mode.js";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// One `startDev` process on an app linked to this checkout. One save changes
// several files at once: a module exports a new function, a second module
// imports it, and a component threads a new prop down to its child. The
// window must take the whole batch, never the importer against the old
// module or the child without its new prop. Skipped where the Windows App
// SDK was not restored.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..");
const TIMEOUT_MILLISECONDS = 300_000;
const EDIT_TIMEOUT_MILLISECONDS = 60_000;
const POLL_MILLISECONDS = 100;
// Long enough for the dev server to have tried one save before the next.
const SETTLE_MILLISECONDS = 1500;

const PERIODS_BEFORE = "export function periodName(span: string) {\n  return `this ${span}`;\n}\n";
const PERIODS_AFTER = `${PERIODS_BEFORE}\nexport function beforeName(span: string) {\n  return \`last \${span}\`;\n}\n`;
const SENTENCES_BEFORE = "import { periodName } from \"./periods.ts\";\n\nexport function sentence(span: string) {\n  return periodName(span);\n}\n";
const SENTENCES_AFTER = "import { beforeName, periodName } from \"./periods.ts\";\n\nexport function sentence(span: string) {\n  return `${periodName(span)} vs ${beforeName(span)}`;\n}\n";

const CHILD_BEFORE = `<script lang="ts">
  import { TextBlock } from "winui-svelte/components";
  import { sentence } from "./sentences.ts";

  const POLL_MILLISECONDS = 200;
  const { span }: { span: string } = $props();

  $effect(() => {
    const timer = setInterval(() => console.log("probe", JSON.stringify({ text: sentence(span) })), POLL_MILLISECONDS);
    return () => clearInterval(timer);
  });
</script>

<TextBlock text={sentence(span)} />
`;
const CHILD_AFTER = `<script lang="ts">
  import { TextBlock } from "winui-svelte/components";
  import { sentence } from "./sentences.ts";

  const POLL_MILLISECONDS = 200;
  const { span, range }: { span: string; range: { span: string } } = $props();

  $effect(() => {
    const timer = setInterval(() => console.log("probe", JSON.stringify({ text: sentence(span), range: range.span })), POLL_MILLISECONDS);
    return () => clearInterval(timer);
  });
</script>

<TextBlock text={sentence(range.span)} />
`;
const APP_BEFORE = `<script lang="ts">
  import Child from "./Child.svelte";
</script>

<Child span="week" />
`;
const APP_AFTER = `<script lang="ts">
  import Child from "./Child.svelte";
</script>

<Child span="week" range={{ span: "week" }} />
`;

test("one save that adds an export, imports it and threads a new prop applies as a whole", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  mkdirSync(path.join(PACKAGE_ROOT, ".verify"), { recursive: true });
  const root = mkdtempSync(path.join(PACKAGE_ROOT, ".verify", "batch-swap-"));
  const files: Record<string, string> = {
    "package.json": "{ \"name\": \"batch-swap-app\", \"type\": \"module\" }\n",
    "main.ts": `import { startDev } from "winui-svelte/dev";

process.exitCode = await startDev({
  root: import.meta.dirname,
  component: "/App.svelte",
  window: { title: "Batch swap", isHidden: true, isBackground: true }
});
`,
    "periods.ts": PERIODS_BEFORE,
    "sentences.ts": SENTENCES_BEFORE,
    "Child.svelte": CHILD_BEFORE,
    "App.svelte": APP_BEFORE
  };
  for (const [file, text] of Object.entries(files)) {
    writeFileSync(path.join(root, file), text);
  }

  const installed = path.join(root, "node_modules", "winui-svelte");
  mkdirSync(path.dirname(installed), { recursive: true });
  symlinkSync(PACKAGE_ROOT, installed, "junction");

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

    assert.match(output, expected, output.split("\n").filter(line => !line.startsWith("probe")).slice(-40).join("\n"));
    assert.equal(child.exitCode, null, "the process ended");
  }

  try {
    await shows(/probe \{"text":"this week"\}/u);
    // The order an agent's multi-file edit writes them, one save at a time: the
    // importer before what it imports, the child before the parent that passes its prop.
    output = "";
    for (const [file, text] of [
      ["sentences.ts", SENTENCES_AFTER],
      ["Child.svelte", CHILD_AFTER],
      ["App.svelte", APP_AFTER],
      ["periods.ts", PERIODS_AFTER]
    ] as const) {
      writeFileSync(path.join(root, file), text);
      await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
    }

    await shows(/probe \{"text":"this week vs last week","range":"week"\}/u);
  } finally {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"]);
    // The link first, so removing the app can never follow it into the package.
    unlinkSync(installed);
    rmSync(root, {
      recursive: true,
      force: true,
      maxRetries: 5
    });
  }
});
