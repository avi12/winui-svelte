import { IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { startSavedApp } from "#test/support/saved-app.ts";
import type { Save } from "#test/support/saved-app.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

// What a person has under way on a page goes on while the page is saved: the
// text they typed and the caret in it, the keyboard focus, how far a list is
// scrolled, an animation that runs, and a page kept in memory behind another.
// None of these is $state, so only controls that are never made again, and
// never leave the window, keep them.

const TIMEOUT_MILLISECONDS = 300_000;
const PAGE_FILE = "Page.svelte";
const FIELD_FILE = "Field.svelte";
const GOES_ON = "focus true text typed caret 3\\+2 lost 0 scroll 120 controls 3 behind kept";

const PAGE = `<script lang="ts">
  import { Border, Navigator, NavigationCacheMode, ScrollViewer, StackPanel, TextBlock } from "winui-svelte/components";
  import type { NavigatorHandle } from "winui-svelte/components";
  import { control } from "winui-svelte";
  import Behind from "./Behind.svelte";
  import Field from "./Field.svelte";
  import Front from "./Front.svelte";
  import { seen, shown } from "./seen.ts";

  const REPORT_MILLISECONDS = 100;
  const SCROLL_OFFSET = 120;
  const START_MILLISECONDS = 1500;
  const version = "one";
  let navigator = $state<NavigatorHandle>();
  let scroller: { verticalOffset: number; changeView(x: null, y: number, zoom: null, isInstant: boolean): boolean } | undefined;
  let animated: { opacity: number } | undefined;

  $effect(() => {
    if (!shown.isStarted) {
      shown.isStarted = true;
      navigator?.navigate({ page: { component: Behind, cacheMode: NavigationCacheMode.Required } });
      navigator?.navigate({ page: Front });
      setTimeout(() => {
        scroller?.changeView(null, SCROLL_OFFSET, null, true);
        const { box } = shown;
        if (box) {
          box.text = "typed";
          box.focus(3);
          box.select(3, 2);
          shown.lost = 0;
        }
      }, START_MILLISECONDS);
    }

    const timer = setInterval(() => {
      const { box } = shown;
      console.log(\`page \${version} focus \${box?.focusState !== 0} text \${box?.text} caret \${box?.selectionStart}+\${box?.selectionLength} lost \${shown.lost} scroll \${scroller?.verticalOffset} controls \${seen.size} behind \${shown.behind.size === 1 ? "kept" : "remade"} opacity=\${animated?.opacity.toFixed(4)}\`);
    }, REPORT_MILLISECONDS);
    return () => clearInterval(timer);
  });
</script>

<StackPanel>
  <TextBlock text="title one" />
  <Field label="Name" />
  <ScrollViewer height={100} {@attach control<NonNullable<typeof scroller>>(made => { scroller = made; seen.add(made); })}>
    <StackPanel>
      <Border height={600}><TextBlock text="tall" /></Border>
    </StackPanel>
  </ScrollViewer>
  <Border class="animated" {@attach control<NonNullable<typeof animated>>(made => { animated = made; seen.add(made); })}><TextBlock text="moving" /></Border>
  <Navigator bind:handle={navigator} />
</StackPanel>

<style>
  .animated {
    animation: appear 200s linear both;
  }

  @keyframes appear {
    from {
      opacity: 0;
    }

    to {
      opacity: 1;
    }
  }
</style>
`;

const FIELD = `<script lang="ts">
  import { TextBox } from "winui-svelte/components";
  import { control } from "winui-svelte";
  import { seen, shown } from "./seen.ts";

  const { label }: { label: string } = $props();
</script>

<TextBox header={label} onlostfocus={() => { shown.lost += 1; }} {@attach control<NonNullable<typeof shown.box>>(made => { shown.box = made; seen.add(made); })} />
`;

const FILES = {
  "App.svelte": `<script lang="ts">
  import { StackPanel } from "winui-svelte/components";
  import Page from "./${PAGE_FILE}";
</script>

<StackPanel>
  <Page />
</StackPanel>
`,
  "Behind.svelte": `<script lang="ts">
  import { TextBlock } from "winui-svelte/components";
  import { shown } from "./seen.ts";

  shown.behind.add({});
</script>

<TextBlock text="behind" />
`,
  "Front.svelte": `<script lang="ts">
  import { TextBlock } from "winui-svelte/components";
</script>

<TextBlock text="front" />
`,
  // In a module no save reaches
  "seen.ts": `interface Box {
  text: string;
  readonly focusState: number;
  readonly selectionStart: number;
  readonly selectionLength: number;
  focus(state: number): boolean;
  select(start: number, length: number): void;
}

export const seen = new Set<unknown>();
export const shown: { isStarted: boolean; lost: number; box?: Box; behind: Set<object> } = { isStarted: false, lost: 0, behind: new Set() };
`,
  [PAGE_FILE]: PAGE,
  [FIELD_FILE]: FIELD
};

function opacities(output: string) {
  return [...output.matchAll(/opacity=([\d.]+)/gu)].map(([, value]) => Number(value));
}

test("typed text, caret, focus, scroll, an animation and a page behind go on while their page is saved", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async context => {
  const app = startSavedApp({
    name: "page-swap",
    files: FILES,
    never: /focus false|lost [1-9]|remade|text (?!typed)/u
  });
  let shownBefore = 0;

  // The animation is where it was or further, and never started again
  async function saves(save: Omit<Save, "file"> & Partial<Pick<Save, "file">>) {
    const output = await app.saves({
      file: PAGE_FILE,
      ...save
    });
    const values = opacities(output);
    assert.ok(values.every(value => value >= shownBefore), `${shownBefore} then ${values.join(" ")}`);
    const last = values.at(-1) ?? 0;
    assert.ok(last > shownBefore, "the animation runs");
    shownBefore = last;
  }

  try {
    await app.shows(new RegExp(`page one ${GOES_ON}`, "u"));

    await context.test("the text of the page", () => saves({
      from: "title one",
      to: "title two",
      expected: new RegExp(`swapped[^]*page one ${GOES_ON}`, "u")
    }));
    await context.test("its script", () => saves({
      from: "version = \"one\"",
      to: "version = \"two\"",
      expected: new RegExp(`page two ${GOES_ON}`, "u")
    }));
    await context.test("a component written before them", () => saves({
      from: "<StackPanel>",
      to: "<StackPanel>\n  <TextBlock text=\"new\" />",
      expected: new RegExp(`swapped[^]*page two ${GOES_ON}`, "u")
    }));
    await context.test("a prop of the component that has the text box", () => saves({
      from: "label=\"Name\"",
      to: "label=\"Full name\"",
      expected: new RegExp(`swapped[^]*page two ${GOES_ON}`, "u")
    }));
    await context.test("the component that has the text box", () => saves({
      file: FIELD_FILE,
      from: "header={label}",
      to: "header={`${label}:`}",
      expected: new RegExp(`swapped[^]*page two ${GOES_ON}`, "u")
    }));
    await context.test("the component around the page", () => saves({
      file: "App.svelte",
      from: "<StackPanel>",
      to: "<StackPanel spacing={4}>",
      expected: new RegExp(`swapped[^]*page two ${GOES_ON}`, "u")
    }));
    await context.test("a version that cannot mount, and the good one after it", async () => {
      await saves({
        from: "text=\"tall\"",
        to: "text={undefined.tall}",
        expected: new RegExp(`could not mount[^]*page two ${GOES_ON}`, "u")
      });
      await saves({
        from: "text={undefined.tall}",
        to: "text=\"taller\"",
        expected: new RegExp(`page two ${GOES_ON}`, "u")
      });
    });
  } finally {
    app.stop();
  }
});
