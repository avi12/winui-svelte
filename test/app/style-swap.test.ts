import { IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { backgroundEnvironment } from "#src/window/events/background-mode.js";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// One `startDev` process on an app linked to this checkout, whose global sheet
// is edited into a rule a FontIcon cannot take all of (`text-wrap` on a class
// a TextBlock and a FontIcon share), and whose component is then saved with a
// syntax error. Neither may end the window: the sheet's other declarations
// apply, the refused swap leaves the code that was on screen, and the next
// save swaps in the same window of the same process. A :disabled rule saved
// while its button is disabled (its state's storyboard running) must swap as
// well. Skipped where the
// Windows App SDK was not restored.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..");
const TIMEOUT_MILLISECONDS = 600_000;
const EDIT_TIMEOUT_MILLISECONDS = 60_000;
const POLL_MILLISECONDS = 100;

const QUIET_SHEET = ".quiet {\n  opacity: 0.7;\n}\n";
const WRAPPING_SHEET = ".quiet {\n  opacity: 0.6;\n  text-wrap: wrap;\n}\n";

function disabledSheet(color: string) {
  return `${QUIET_SHEET}\n.cell {\n  background-color: transparent;\n\n  &:disabled {\n    background-color: ${color};\n  }\n}\n`;
}

function app(label: string) {
  return `<script lang="ts">
  import { Button, FontIcon, StackPanel, TextBlock } from "winui-svelte/components";
  import "./theme.css";

  const POLL_MILLISECONDS = 200;

  $effect(() => {
    const timer = setInterval(() => console.log("probe", JSON.stringify({ label: "${label}", pid: process.pid })), POLL_MILLISECONDS);
    return () => clearInterval(timer);
  });
</script>

<StackPanel>
  <TextBlock class="quiet" text="${label}" />
  <FontIcon class="quiet" glyph="&#xE700;" />
  <Button class="cell" content="cell" isEnabled={false} />
</StackPanel>
`;
}

const APP_FILES: Record<string, string> = {
  "package.json": "{ \"name\": \"style-swap-app\", \"type\": \"module\" }\n",
  "main.ts": `import { startDev } from "winui-svelte/dev";

process.exitCode = await startDev({
  root: import.meta.dirname,
  component: "/App.svelte",
  window: { title: "Style swap", isHidden: true, isBackground: true }
});
`,
  "theme.css": QUIET_SHEET,
  "App.svelte": app("first")
};

test("a sheet a control cannot take all of, and a save that does not compile, leave the window up and the next save swaps", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async context => {
  mkdirSync(path.join(PACKAGE_ROOT, ".verify"), { recursive: true });
  const root = mkdtempSync(path.join(PACKAGE_ROOT, ".verify", "style-swap-"));
  for (const [file, text] of Object.entries(APP_FILES)) {
    writeFileSync(path.join(root, file), text);
  }

  // Linked, as an app on a checkout has it.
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
    await shows(/probe \{"label":"first"/u);
    const pid = child.pid ?? 0;

    await context.test("a sheet with a property a FontIcon lacks", async () => {
      output = "";
      writeFileSync(path.join(root, "theme.css"), WRAPPING_SHEET);
      await shows(/<font-icon> has no TextWrapping/u);
      output = "";
      await shows(new RegExp(`probe \\{"label":"first","pid":${pid}\\}`, "u"));
      writeFileSync(path.join(root, "App.svelte"), app("second"));
      await shows(new RegExp(`probe \\{"label":"second","pid":${pid}\\}`, "u"));
    });

    await context.test("a :disabled rule saved while its button is disabled", async () => {
      for (const color of ["red", "blue"]) {
        output = "";
        writeFileSync(path.join(root, "theme.css"), disabledSheet(color));
        await shows(/hot updated: \/theme\.css/u);
        output = "";
        await shows(new RegExp(`probe \\{"label":"second","pid":${pid}\\}`, "u"));
        assert.doesNotMatch(output, /active Animation or Storyboard/u);
      }
    });

    await context.test("a save that does not compile", async () => {
      output = "";
      writeFileSync(path.join(root, "App.svelte"), `${app("broken")}\n<StackPanel>\n`);
      await shows(/App\.svelte could not be swapped/u);
      output = "";
      await shows(new RegExp(`probe \\{"label":"second","pid":${pid}\\}`, "u"));
      writeFileSync(path.join(root, "App.svelte"), app("third"));
      await shows(new RegExp(`probe \\{"label":"third","pid":${pid}\\}`, "u"));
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
