import { IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { startSavedApp } from "#test/support/saved-app.ts";
import { test } from "node:test";

// A component goes on when a save writes another container around it, or takes
// one away: WinUI refuses a control that has a parent, so its control must
// leave the old place before the new one takes it. Skipped where the Windows
// App SDK was not restored.

const TIMEOUT_MILLISECONDS = 180_000;
const APP_FILE = "App.svelte";
const PAGE_FILE = "Page.svelte";
const LAYOUT_FILE = "Layout.svelte";
const NEVER = /hot update failed|counter \w+ new|shown stale/u;

const APP = `<script lang="ts">
  import { StackPanel } from "winui-svelte/components";
  import Page from "./${PAGE_FILE}";
</script>

<Page />
`;

const PAGE = `<script lang="ts">
  import { Border, ListView, StackPanel, TextBlock } from "winui-svelte/components";
  import Counter from "./Counter.svelte";
  import Layout from "./${LAYOUT_FILE}";
</script>

<StackPanel>
  <Counter name="plain" />
  <Layout><Counter name="within" /></Layout>
  <ListView items={["a"]} key={name => name} height={100}>
    {#snippet item(name)}
      <Counter name="row" />
    {/snippet}
  </ListView>
</StackPanel>
`;

const LAYOUT = `<script lang="ts">
  import { Border, StackPanel } from "winui-svelte/components";
  import type { Snippet } from "svelte";
  let { children }: { children: Snippet } = $props();
</script>

<Border>{@render children()}</Border>
`;

// Says whether it was made again, and whether its control still shows its state
const COUNTER = `<script lang="ts">
  import { TextBlock } from "winui-svelte/components";
  import { elementRef } from "winui-svelte";

  const REPORT_MILLISECONDS = 100;
  const KEPT_COUNT = 20;
  let { name }: { name: string } = $props();
  const text = elementRef();
  let count = $state(0);

  $effect(() => {
    const timer = setInterval(() => {
      const isShown = Number(text.current?.text) === count;
      count += 1;
      console.log(\`counter \${name} \${count > KEPT_COUNT ? "kept" : "new"} shown \${isShown ? "well" : "stale"}\`);
    }, REPORT_MILLISECONDS);
    return () => clearInterval(timer);
  });
</script>

<TextBlock text={String(count)} {@attach text.attach} />
`;

const EVERY_COUNTER = ["plain", "within", "row"].map(name => `(?=[^]*counter ${name} kept shown well)`).join("");

test("a component goes on in another container", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async context => {
  const app = startSavedApp({
    name: "wrap",
    files: {
      [APP_FILE]: APP,
      [PAGE_FILE]: PAGE,
      [LAYOUT_FILE]: LAYOUT,
      "Counter.svelte": COUNTER
    },
    never: NEVER
  });

  try {
    await app.shows(new RegExp(EVERY_COUNTER, "u"));

    for (const { name, file, plain, wrapped } of [
      {
        name: "the root of the window",
        file: APP_FILE,
        plain: "<Page />",
        wrapped: "<StackPanel><Page /></StackPanel>"
      },
      {
        name: "a component in a panel",
        file: PAGE_FILE,
        plain: "<Counter name=\"plain\" />",
        wrapped: "<Border><Counter name=\"plain\" /></Border>"
      },
      {
        name: "the root of a list's row",
        file: PAGE_FILE,
        plain: "<Counter name=\"row\" />",
        wrapped: "<StackPanel><TextBlock text=\"row\" /><Counter name=\"row\" /></StackPanel>"
      },
      {
        name: "what another component wrote in the saved one",
        file: LAYOUT_FILE,
        plain: "<Border>{@render children()}</Border>",
        wrapped: "<StackPanel><Border padding={4}>{@render children()}</Border></StackPanel>"
      }
    ]) {
      await context.test(name, async () => {
        for (const [from, to] of [[plain, wrapped], [wrapped, plain]] as const) {
          await app.saves({
            file,
            from,
            to,
            expected: new RegExp(`swapped${EVERY_COUNTER}`, "u")
          });
        }
      });
    }

    await context.test("a component beside the container it was in", async () => {
      const inside = "<Border><Counter name=\"plain\" /></Border>";
      for (const [from, to] of [
        ["<Counter name=\"plain\" />", inside],
        [inside, "<Counter name=\"plain\" /><Border><TextBlock text=\"other\" /></Border>"]
      ] as const) {
        await app.saves({
          file: PAGE_FILE,
          from,
          to,
          expected: new RegExp(`swapped${EVERY_COUNTER}`, "u")
        });
      }
    });
  } finally {
    app.stop();
  }
});
