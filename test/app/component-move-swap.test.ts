import { IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { backgroundEnvironment } from "#src/window/events/background-mode.js";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// One `startDev` process on an app linked to this checkout whose styled child
// component is moved to another folder and back (its importer rewritten and
// the old file deleted, in either order), then has its class renamed. An
// importer saved before the file it imports exists swaps once the file is
// written. A rule of the copy that moved away no longer applies once it is
// gone (a :global rule shows it). A padding rule then changes while its control is mounted. Each swap must keep the component's
// style on the control it shows: the probe reads the opacity its rule sets.
// Skipped where the Windows App SDK was not restored.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..");
const TIMEOUT_MILLISECONDS = 600_000;
const EDIT_TIMEOUT_MILLISECONDS = 60_000;
const POLL_MILLISECONDS = 100;
// Long enough for the dev server to have tried the save before the next one.
const SETTLE_MILLISECONDS = 1500;

function card({ where, className, opacity, marker = "0.8", padding = "padding-top: 24px;\n    padding-inline: 24px;" }: {
  where: string;
  className: string;
  opacity: string;
  marker?: string;
  padding?: string;
}) {
  return `<script lang="ts">
  import { StackPanel, TextBlock } from "winui-svelte/components";
  import { control } from "winui-svelte";

  const POLL_MILLISECONDS = 200;
  let block: { opacity: number } | null = null;
  let box: { padding: { top: number; bottom: number } } | null = null;
  let mark: { opacity: number } | null = null;

  $effect(() => {
    const timer = setInterval(() => console.log("probe", JSON.stringify({ where: "${where}", opacity: block?.opacity.toFixed(2) ?? null, padding: box === null ? null : \`\${box.padding.top},\${box.padding.bottom}\`, marker: mark?.opacity.toFixed(2) ?? null })), POLL_MILLISECONDS);
    return () => clearInterval(timer);
  });
</script>

<StackPanel class="box" {@attach control<NonNullable<typeof box>>(made => {
  box = made;
})}>
  <TextBlock class="${className}" text="card" {@attach control<{ opacity: number }>(made => {
    block = made;
  })} />
  <TextBlock class="marker" text="marker" {@attach control<{ opacity: number }>(made => {
    mark = made;
  })} />
</StackPanel>

<style>
  .${className} {
    opacity: ${opacity};
  }

  .box {
    ${padding}
  }

  :global(.marker) {
    opacity: ${marker};
  }
</style>
`;
}

function app(cardPath: string) {
  return `<script lang="ts">
  import { StackPanel } from "winui-svelte/components";
  import Card from "${cardPath}";
</script>

<StackPanel>
  <Card />
</StackPanel>
`;
}

test("a styled component moved to another folder, then given a renamed class, keeps its style", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async context => {
  mkdirSync(path.join(PACKAGE_ROOT, ".verify"), { recursive: true });
  const root = mkdtempSync(path.join(PACKAGE_ROOT, ".verify", "move-swap-"));
  const files: Record<string, string> = {
    "package.json": "{ \"name\": \"move-swap-app\", \"type\": \"module\" }\n",
    "main.ts": `import { startDev } from "winui-svelte/dev";

process.exitCode = await startDev({
  root: import.meta.dirname,
  component: "/App.svelte",
  window: { title: "Move swap", isHidden: true, isBackground: true }
});
`,
    "Card.svelte": card({
      where: "first",
      className: "title",
      opacity: "0.4"
    }),
    "App.svelte": app("./Card.svelte")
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
    await shows(/probe \{"where":"first","opacity":"0\.40","padding":"24,0","marker":"0\.80"\}/u);

    await context.test("its importer rewritten first, the old file deleted, then the moved file written", async () => {
      mkdirSync(path.join(root, "ui"));
      writeFileSync(path.join(root, "App.svelte"), app("./ui/Card.svelte"));
      await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
      rmSync(path.join(root, "Card.svelte"));
      await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
      writeFileSync(
        path.join(root, "ui", "Card.svelte"),
        card({
          where: "moved",
          className: "title",
          opacity: "0.4",
          marker: "0.7"
        })
      );
      output = "";
      await shows(/probe \{"where":"moved","opacity":"0\.40","padding":"24,0","marker":"0\.70"\}/u);
      output = "";
      await shows(/probe \{"where":"moved","opacity":"0\.40","padding":"24,0","marker":"0\.70"\}/u);
    });

    await context.test("moved back: the new file written, its importer rewritten, then the old file deleted", async () => {
      writeFileSync(
        path.join(root, "Card.svelte"),
        card({
          where: "back",
          className: "title",
          opacity: "0.4",
          marker: "0.9"
        })
      );
      writeFileSync(path.join(root, "App.svelte"), app("./Card.svelte"));
      rmSync(path.join(root, "ui"), {
        recursive: true
      });
      output = "";
      await shows(/probe \{"where":"back","opacity":"0\.40","padding":"24,0","marker":"0\.90"\}/u);
    });

    await context.test("its class renamed, rule and markup in one save", async () => {
      writeFileSync(
        path.join(root, "Card.svelte"),
        card({
          where: "renamed",
          className: "heading",
          opacity: "0.3",
          marker: "0.9"
        })
      );
      output = "";
      await shows(/probe \{"where":"renamed","opacity":"0\.30","padding":"24,0","marker":"0\.90"\}/u);
    });

    await context.test("a padding rule changed while the control is mounted", async () => {
      writeFileSync(
        path.join(root, "Card.svelte"),
        card({
          where: "renamed",
          className: "heading",
          opacity: "0.3",
          marker: "0.9",
          padding: "padding-inline: 24px;\n    padding-block: 24px 16px;"
        })
      );
      output = "";
      await shows(/probe \{"where":"renamed","opacity":"0\.30","padding":"24,16","marker":"0\.90"\}/u);
    });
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
