import { IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { startSavedApp } from "#test/support/saved-app.ts";
import type { Save } from "#test/support/saved-app.ts";
import { test } from "node:test";

// The popups and the states of a page of a real app while it is saved: a
// flyout outside the window's bounds with a backdrop, whose content comes
// later and is written in a {#key}, the lists that ComboBox and AutoSuggestBox
// drop down, a tooltip, and a menu in a window of its own, as the tray's is.

const TIMEOUT_MILLISECONDS = 300_000;
const PAGE_FILE = "Page.svelte";
const STATES = "prop given raw 2 helper 3 typed hello handle true";

const PAGE = `<script lang="ts">
  import { AutoSuggestBox, Border, Button, ComboBox, DesktopAcrylicBackdrop, Flyout, MenuFlyout, MenuFlyoutItem, StackPanel, TextBlock, TextBox, ToolTip, Window } from "winui-svelte/components";
  import type { WindowHandle } from "winui-svelte/components";
  import { control } from "winui-svelte";
  import { untrack } from "svelte";
  import { fly } from "svelte/transition";
  import { counter } from "./counter.svelte.ts";
  import { shown } from "./shown.ts";

  interface Overlaid { native: { control: { isOpen: boolean } } }
  const REPORT_MILLISECONDS = 100;
  const CONTENT_MILLISECONDS = 50;
  const OPEN_MILLISECONDS = 1500;
  const version = "one";
  let { name }: { name: string } = $props();
  const initial = $state({ name: untrack(() => name) });
  let raw = $state.raw({ count: 0 });
  const helper = counter();
  let typed = $state("");
  let handle = $state<WindowHandle>();
  let isOpen = $state(false);
  let isReady = $state(false);
  let isListOpen = $state(false);
  let isTipOpen = $state(false);
  let isMenuOpen = $state(false);
  let month = $state(1);
  let calendar: { isOpen: boolean } | undefined;
  let combo: { isDropDownOpen: boolean } | undefined;
  let suggest: { isSuggestionListOpen: boolean; focus(state: number): boolean } | undefined;
  let tip: { isOpen: boolean } | undefined;
  let menu: { isOpen: boolean } | undefined;

  $effect(() => {
    if (!isOpen) {
      return;
    }

    const timer = setTimeout(() => { isReady = true; }, CONTENT_MILLISECONDS);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    if (!shown.isStarted) {
      shown.isStarted = true;
      raw = { count: 2 };
      untrack(() => helper.add(3));
      initial.name = "given";
      typed = "hello";
      setTimeout(() => {
        month = 4;
        START
      }, OPEN_MILLISECONDS);
    }

    const timer = setInterval(() => {
      console.log(\`page \${version} flyout \${calendar?.isOpen} \${isReady ? "ready" : "empty"} month \${month} combo \${combo?.isDropDownOpen} suggest \${suggest?.isSuggestionListOpen} tip \${tip?.isOpen} menu \${menu?.isOpen} prop \${initial.name} raw \${raw.count} helper \${helper.count} typed \${typed} handle \${handle !== undefined}\`);
    }, REPORT_MILLISECONDS);
    return () => clearInterval(timer);
  });
</script>

<StackPanel>
  <TextBlock text="title one" />
  <TextBox bind:text={typed} />
  <Button content="Month">
    {#snippet flyout()}
      <Flyout bind:open={isOpen} shouldConstrainToRootBounds={false} onclosed={() => console.log("EVENT closed flyout")} {@attach (node: Overlaid) => { calendar = node.native.control; }}>
        {#snippet systemBackdrop()}
          <DesktopAcrylicBackdrop />
        {/snippet}
        {#if isReady}
          {#key month}
            <border in:fly={{ x: 40, duration: 200 }}><TextBlock text={\`month \${month}\`} /></border>
          {/key}
        {/if}
      </Flyout>
    {/snippet}
  </Button>
  <ComboBox isDropDownOpen={isListOpen} ondropdownclosed={() => console.log("EVENT closed combo")} {@attach control<NonNullable<typeof combo>>(made => { combo = made; })}>
    <TextBlock text="first" />
    <TextBlock text="second" />
  </ComboBox>
  <AutoSuggestBox {@attach control<NonNullable<typeof suggest>>(made => { suggest = made; })}>
    <TextBlock text="suggested" />
  </AutoSuggestBox>
  <Button content="Hover">
    {#snippet toolTip()}
      <ToolTip isOpen={isTipOpen} content="tip" onclosed={() => console.log("EVENT closed tip")} {@attach control<NonNullable<typeof tip>>(made => { tip = made; })} />
    {/snippet}
  </Button>
</StackPanel>
<Window title="Menu" isBackground width={200} height={200} bind:handle>
  <Border>
    <Button content="Menu">
      {#snippet flyout()}
        <MenuFlyout bind:open={isMenuOpen} onclosed={() => console.log("EVENT closed menu")} {@attach (node: Overlaid) => { menu = node.native.control; }}>
          <MenuFlyoutItem text="Quit" />
        </MenuFlyout>
      {/snippet}
    </Button>
  </Border>
</Window>
`;

function filesWith(start: string) {
  return {
    "App.svelte": `<script lang="ts">
  import Page from "./${PAGE_FILE}";
</script>

<Page name="first" />
`,
    "counter.svelte.ts": `export function counter() {
  let count = $state(0);
  return {
    get count() {
      return count;
    },
    add(amount: number) {
      count += amount;
    }
  };
}
`,
    "shown.ts": "export const shown = { isStarted: false };\n",
    [PAGE_FILE]: PAGE.replace("START", () => start)
  };
}

// A light-dismiss popup that opens closes the one before it, so each has an app of its own
const CASES = [
  {
    title: "a flyout with a backdrop outside the window, whose content comes later and slides",
    name: "flyout-key",
    start: "isOpen = true;",
    isOn: "flyout true ready month 4",
    never: /EVENT closed|flyout (?:false|undefined)|empty/u
  },
  {
    title: "the list of a ComboBox",
    name: "combo-list",
    start: "isListOpen = true;",
    isOn: "combo true",
    never: /EVENT closed|combo (?:false|undefined)/u
  },
  {
    title: "the suggestion list of an AutoSuggestBox",
    name: "suggestions",
    start: "suggest?.focus(3); if (suggest) { suggest.isSuggestionListOpen = true; }",
    isOn: "suggest true",
    never: /EVENT closed|suggest (?:false|undefined)/u
  },
  {
    title: "a tooltip",
    name: "tooltip",
    start: "isTipOpen = true;",
    isOn: "tip true",
    never: /EVENT closed|tip (?:false|undefined)/u
  },
  {
    title: "a menu in a second window",
    name: "window-menu",
    start: "isMenuOpen = true;",
    isOn: "menu true",
    never: /EVENT closed|menu (?:false|undefined)/u
  }
];

for (const { title, name, start, isOn, never } of CASES) {
  test(`${title} stays open while its page is saved, with every state of the page`, {
    skip: !IS_WINDOWS_APP_SDK_RESTORED,
    timeout: TIMEOUT_MILLISECONDS
  }, async context => {
    const app = startSavedApp({
      name,
      files: filesWith(start),
      never
    });
    const saves: readonly (Omit<Save, "file" | "expected"> & {
      readonly title: string;
      readonly shows: string;
    })[] = [
      {
        title: "its text",
        from: "title one",
        to: "title two",
        shows: "swapped[^]*page one"
      },
      {
        title: "its script",
        from: "version = \"one\"",
        to: "version = \"two\"",
        shows: "page two"
      },
      {
        title: "a component written before them",
        from: "<StackPanel>",
        to: "<StackPanel>\n  <TextBlock text=\"new\" />",
        shows: "swapped[^]*page two"
      },
      {
        title: "a version that cannot mount",
        from: "content=\"Hover\"",
        to: "content={undefined.hover}",
        shows: "could not mount[^]*page two"
      },
      {
        title: "the good one after it",
        from: "content={undefined.hover}",
        to: "content=\"Hovered\"",
        shows: "page two"
      }
    ];

    try {
      await app.shows(new RegExp(`page one [^\\n]*${isOn} [^\\n]*${STATES}`, "u"));
      await app.settles();

      for (const { title: saved, shows, from, to } of saves) {
        await context.test(saved, async () => {
          await app.saves({
            file: PAGE_FILE,
            from,
            to,
            expected: new RegExp(`${shows} [^\\n]*${isOn} [^\\n]*${STATES}`, "u")
          });
        });
      }
    } finally {
      app.stop();
    }
  });
}
