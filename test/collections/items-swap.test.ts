import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import type { Report } from "#test/support/example-process.ts";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// A saved edit that adds a Hyperlink with an access key handler beside an
// ItemsView with `bind:selectedKey` is swapped into the open window, where the
// selection still works. Skipped where the Windows App SDK was not restored.

const TIMEOUT_MILLISECONDS = 300_000;
const ANSWER_MILLISECONDS = 3000;
const ATTEMPTS = 20;
const COMPONENT = path.join(import.meta.dirname, "..", "..", "examples", "items", "ItemsApp.svelte");
const ITEMS_VIEW = "<ItemsView item={rowOf} items={rows} key={row => row.id} bind:selectedKey />";
const ADDED = `<StackPanel>
      <RichTextBlock>
        <Paragraph>
          <Hyperlink accessKey="L" onaccesskeyinvoked={() => report("invoked")}><Run text="link" /></Hyperlink>
        </Paragraph>
      </RichTextBlock>
      ${ITEMS_VIEW}
    </StackPanel>`;
const IMPORTS = "import { BreadcrumbBar, ItemsRepeater, ItemsView, ";
const ADDED_IMPORTS = "import { Hyperlink, Paragraph, RichTextBlock, Run, StackPanel, ";

test("adding an access key handler and a bound ItemsView hot swaps into the open window", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const original = readFileSync(COMPONENT, "utf8");
  const example = ExampleProcess.start({
    entry: "examples/items/main.ts",
    flags: ["--view", "itemsView"]
  });
  try {
    await example.settled({
      command: {
        cmd: "stats"
      },
      kind: "stats"
    });
    writeFileSync(
      COMPONENT,
      original.replace(IMPORTS, `${ADDED_IMPORTS}BreadcrumbBar, ItemsRepeater, ItemsView, `)
        .replace(ITEMS_VIEW, ADDED)
        .replace("live: liveRows(),", "live: liveRows(),\n      isSwapped: true,")
    );
    // The harness keeps every handler, so the replaced component answers too:
    // only the new one's reports count, once it is there.
    const fromSwapped = {
      command: {
        cmd: "stats"
      },
      kind: "stats",
      timeoutMilliseconds: ANSWER_MILLISECONDS,
      isWanted: (report: Report) => report["isSwapped"] === true
    };
    let swapped: Report | undefined;
    for (let iAttempt = 0; swapped === undefined && iAttempt < ATTEMPTS; iAttempt += 1) {
      swapped = await example.ask(fromSwapped).catch(() => undefined);
    }

    assert.ok(swapped, "the edit never reached the window");
    example.send({
      cmd: "select",
      key: "row-1"
    });
    const selected = await example.ask(fromSwapped);
    assert.equal(selected["selectedKey"], "row-1");
    example.send({ cmd: "close" });
    assert.equal(await example.exited, 0);
  } finally {
    writeFileSync(COMPONENT, original);
    example.kill();
  }
});
