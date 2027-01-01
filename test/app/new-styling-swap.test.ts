import { IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { backgroundEnvironment } from "#src/window/events/background-mode.js";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// One `startDev` process on an app that styles nothing, whose component is
// then saved writing a `class` on a host element, and then rendering a new
// child component that writes one. Neither swap may throw "A class or style
// reached <grid> from a component that never writes one" into the window: the
// swapped code carries the CSS engine in, and the window keeps its process.
// Skipped where the Windows App SDK was not restored.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..");
const TIMEOUT_MILLISECONDS = 600_000;
const EDIT_TIMEOUT_MILLISECONDS = 60_000;
const POLL_MILLISECONDS = 100;
const FAILURE = /never writes one|no renderer is active/u;

function app({ label, markup, imports = "" }: { label: string; markup: string; imports?: string }) {
  return `<script lang="ts">
  import { Border, Grid, StackPanel, TextBlock } from "winui-svelte/components";
${imports}
  const POLL_MILLISECONDS = 200;

  $effect(() => {
    const timer = setInterval(() => console.log("probe", JSON.stringify({ label: "${label}", pid: process.pid })), POLL_MILLISECONDS);
    return () => clearInterval(timer);
  });
</script>

${markup}
`;
}

const PLAIN = app({
  label: "plain",
  markup: "<Grid>\n  <Border><TextBlock text=\"plain\" /></Border>\n</Grid>"
});

const CHILD = `<script lang="ts">
  import { Border, Grid, TextBlock } from "winui-svelte/components";
</script>

<Grid class="quiet"><Border class="quiet"><TextBlock text="child" /></Border></Grid>

<style>
  .quiet {
    opacity: 0.7;
  }
</style>
`;

const APP_FILES: Record<string, string> = {
  "package.json": "{ \"name\": \"new-styling-app\", \"type\": \"module\" }\n",
  "main.ts": `import { startDev } from "winui-svelte/dev";

process.exitCode = await startDev({
  root: import.meta.dirname,
  component: "/App.svelte",
  window: { title: "New styling", isHidden: true, isBackground: true }
});
`,
  "App.svelte": PLAIN
};

test("a swap that first writes a class or renders a component that does keeps the window and its process", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async context => {
  mkdirSync(path.join(PACKAGE_ROOT, ".verify"), { recursive: true });
  const root = mkdtempSync(path.join(PACKAGE_ROOT, ".verify", "new-styling-"));
  for (const [file, text] of Object.entries(APP_FILES)) {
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
    await shows(/probe \{"label":"plain"/u);
    const pid = child.pid ?? 0;

    await context.test("a class written for the first time on a host element", async () => {
      output = "";
      writeFileSync(
        path.join(root, "App.svelte"), app({
        label: "classed",
        markup: "<Grid class=\"quiet\">\n  <Border class=\"quiet\"><TextBlock text=\"plain\" /></Border>\n</Grid>\n\n<style>\n  .quiet {\n    opacity: 0.7;\n  }\n</style>"
      })
      );
      await shows(new RegExp(`probe \\{"label":"classed","pid":${pid}\\}`, "u"));
      assert.doesNotMatch(output, FAILURE);
    });

    await context.test("a new child component that writes a class", async () => {
      output = "";
      writeFileSync(path.join(root, "Child.svelte"), CHILD);
      writeFileSync(
        path.join(root, "App.svelte"), app({
        label: "child",
        imports: "  import Child from \"./Child.svelte\";\n",
        markup: "<StackPanel>\n  <Child />\n</StackPanel>"
      })
      );
      await shows(new RegExp(`probe \\{"label":"child","pid":${pid}\\}`, "u"));
      assert.doesNotMatch(output, FAILURE);
    });
  } finally {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"]);
    unlinkSync(installed);
    rmSync(root, {
      recursive: true,
      force: true,
      maxRetries: 5
    });
  }
});
