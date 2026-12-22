import { IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { backgroundEnvironment } from "#src/window/events/background-mode.js";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// A window whose scroll viewer holds a card with a sticky header; the header's
// child is opaque only under `@container scroll-state(stuck: top)`. The app
// scrolls until the header is held, back to the top, held again, then moves
// the card down by a layout change alone and scrolls to the end with the card
// in view, and logs the child's opacity after
// each step. Skipped where the Windows App SDK was not restored.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..");
const TIMEOUT_MILLISECONDS = 300_000;
const RUN_TIMEOUT_MILLISECONDS = 120_000;
const POLL_MILLISECONDS = 100;

const APP = `<script lang="ts">
  import { Border, ScrollViewer, StackPanel, TextBlock } from "winui-svelte/components";
  import { control } from "winui-svelte";

  const STEP_MILLISECONDS = 700;
  let scroller: { changeView(x: null, y: number, zoom: null, isInstant: boolean): boolean } | null = null;
  let ground: { opacity: number } | null = null;
  let spacer = $state(100);
  let trailing = $state(200);

  const steps: [string, () => void][] = [
    ["top", () => scroller?.changeView(null, 0, null, true)],
    ["held", () => scroller?.changeView(null, 200, null, true)],
    ["back to top", () => scroller?.changeView(null, 0, null, true)],
    ["held again", () => scroller?.changeView(null, 200, null, true)],
    ["card moved below the edge", () => { spacer = 400; }],
    ["trailing space removed", () => { trailing = 0; }],
    ["scrolled to the end, card in view", () => scroller?.changeView(null, 10000, null, true)]
  ];

  $effect(() => {
    let index = 0;
    const timer = setInterval(() => {
      const previous = steps[index - 1];
      if (previous !== undefined) {
        console.log("step", JSON.stringify({ step: previous[0], opacity: ground?.opacity.toFixed(1) ?? null }));
      }

      const next = steps[index];
      index++;
      if (next === undefined) {
        clearInterval(timer);
        console.log("done");
        return;
      }

      next[1]();
    }, STEP_MILLISECONDS);
    return () => clearInterval(timer);
  });
</script>

<ScrollViewer height={300} {@attach control<typeof scroller & object>(made => { scroller = made; })}>
  <StackPanel>
    <Border height={spacer} />
    <StackPanel height={200}>
      <Border class="head" height={40}>
        <Border class="ground" {@attach control<{ opacity: number }>(made => { ground = made; })} />
      </Border>
      <TextBlock text="rows" />
    </StackPanel>
    <Border height={trailing} />
  </StackPanel>
</ScrollViewer>

<style>
  .head {
    position: sticky;
    top: 0;
    container-type: scroll-state;
  }

  .ground {
    opacity: 0;
  }

  @container scroll-state(stuck: top) {
    .ground {
      opacity: 1;
    }
  }
</style>
`;

test("a scroll-state container is stuck only while its pin holds it", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  mkdirSync(path.join(PACKAGE_ROOT, ".verify"), { recursive: true });
  const root = mkdtempSync(path.join(PACKAGE_ROOT, ".verify", "sticky-stuck-"));
  const files: Record<string, string> = {
    "package.json": "{ \"name\": \"sticky-stuck-app\", \"type\": \"module\" }\n",
    "main.ts": `import { startDev } from "winui-svelte/dev";

process.exitCode = await startDev({
  root: import.meta.dirname,
  component: "/App.svelte",
  window: { title: "Sticky stuck", isHidden: true, isBackground: true }
});
`,
    "App.svelte": APP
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

  try {
    const deadline = Date.now() + RUN_TIMEOUT_MILLISECONDS;
    while (!output.includes("done") && child.exitCode === null && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, POLL_MILLISECONDS));
    }

    const steps = [...output.matchAll(/^step \{"step":"(?<step>[^"]+)","opacity":"(?<opacity>[^"]+)"\}$/gmu)].map(({ groups }) => [
      groups?.["step"],
      groups?.["opacity"]
    ]);
    assert.deepEqual(steps, [
      ["top", "0.0"],
      ["held", "1.0"],
      ["back to top", "0.0"],
      ["held again", "1.0"],
      ["card moved below the edge", "0.0"],
      ["trailing space removed", "0.0"],
      ["scrolled to the end, card in view", "0.0"]
    ], output.split("\n").slice(-40).join("\n"));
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
