import { IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { startSavedApp } from "#test/support/saved-app.ts";
import type { Save } from "#test/support/saved-app.ts";
import { test } from "node:test";

// An overlay that is open stays open while the component that writes it is
// saved: one `startDev` process for each kind, whose window reports what
// WinUI says of the native overlay and every event that says it closed. In
// 0.2.4 the first save closed it. Skipped where the Windows App SDK was not restored.

const TIMEOUT_MILLISECONDS = 300_000;
const COMPONENT_FILE = "Calendar.svelte";
const APP_FILE = "App.svelte";
const DAY_FILE = "Day.svelte";
const CLOSED = /EVENT closed|shown (?:false|undefined)|bound false|controls (?!1\b)/u;
const CONTENT = "<TextBlock text=\"one\" {@attach control<{ text: string; opacity: number }>(made => { inside = made; })} />\n    <Day />";

interface Overlay {
  readonly name: string;
  readonly imports: string;
  /** The overlay with its content, in what it needs around it. */
  readonly markup: string;
  /** The script expression that asks WinUI whether the overlay is on screen. */
  readonly isShown: string;
}

const OVERLAYS: readonly Overlay[] = [
  {
    name: "Flyout",
    imports: "Button, Flyout",
    markup: `<Button content="Year">
    {#snippet flyout()}
      <Flyout bind:open={isOpen} onclosed={() => { console.log("EVENT closed"); }} {@attach (node: Overlaid) => { overlay = node.native.control; seen.add(node.native.control); }}>
        ${CONTENT}
      </Flyout>
    {/snippet}
  </Button>`,
    isShown: "overlay?.isOpen"
  },
  {
    name: "Popup",
    imports: "Popup",
    markup: `<Popup bind:isOpen onclosed={() => { console.log("EVENT closed"); }} {@attach (node: Overlaid) => { overlay = node.native.control; seen.add(node.native.control); }}>
    ${CONTENT}
  </Popup>`,
    isShown: "overlay?.isOpen"
  },
  {
    name: "ContentDialog",
    imports: "ContentDialog",
    markup: `<ContentDialog title="Dialog" closeButtonText="Close" bind:open={isOpen} onresult={() => { console.log("EVENT closed"); }} {@attach (node: Overlaid) => { overlay = node.native.control; seen.add(node.native.control); }}>
    ${CONTENT}
  </ContentDialog>`,
    isShown: "overlay?.isLoaded"
  }
];

function componentWith({ imports, markup, isShown }: Overlay) {
  return `<script lang="ts">
  import { StackPanel, TextBlock, ${imports} } from "winui-svelte/components";
  import { control } from "winui-svelte";
  import Day from "./Day.svelte";
  import { seen } from "./seen.ts";

  interface Overlaid { native: { control: { isOpen?: boolean; isLoaded?: boolean } } }
  const REPORT_MILLISECONDS = 100;
  const OPEN_MILLISECONDS = 500;
  let { note = "none" }: { note?: string } = $props();
  let isOpen = $state(false);
  let wasOpened = $state(false);
  let overlay: Overlaid["native"]["control"] | undefined;
  let inside: { text: string; opacity: number } | undefined;
  const version = "first";

  $effect(() => {
    const timer = setInterval(() => {
      if (!wasOpened) {
        wasOpened = true;
        setTimeout(() => { isOpen = true; }, OPEN_MILLISECONDS);
      }

      console.log(\`probe \${version} bound \${isOpen} shown \${${isShown}} text \${inside?.text} opacity \${inside?.opacity} note \${note} controls \${seen.size}\`);
    }, REPORT_MILLISECONDS);
    return () => clearInterval(timer);
  });
</script>

<StackPanel>
  ${markup}
</StackPanel>
`;
}

const APP = `<script lang="ts">
  import { StackPanel, TextBlock } from "winui-svelte/components";
  import Calendar from "./${COMPONENT_FILE}";

  const appVersion = "one";
  $effect(() => {
    console.log(\`app \${appVersion}\`);
  });
</script>

<StackPanel>
  <TextBlock text="title one" />
  <Calendar />
</StackPanel>
`;

// A component written in the overlay, with a state that tells whether it was made again
const DAY = `<script lang="ts">
  import { TextBlock } from "winui-svelte/components";

  const REPORT_MILLISECONDS = 100;
  const KEPT_COUNT = 20;
  const token = $state({ count: 0 });
  const dayVersion = "one";

  $effect(() => {
    const timer = setInterval(() => {
      token.count += 1;
      console.log(\`day \${dayVersion} \${token.count > KEPT_COUNT ? "kept" : "new"}\`);
    }, REPORT_MILLISECONDS);
    return () => clearInterval(timer);
  });
</script>

<TextBlock text="day one" />
`;

for (const overlay of OVERLAYS) {
  test(`an open ${overlay.name} stays open while its component is saved`, {
    skip: !IS_WINDOWS_APP_SDK_RESTORED,
    timeout: TIMEOUT_MILLISECONDS
  }, async context => {
    const app = startSavedApp({
      name: `overlay-${overlay.name.toLowerCase()}`,
      files: {
        [APP_FILE]: APP,
        [DAY_FILE]: DAY,
        // Every control the overlay had, in a module no save reaches
        "seen.ts": "export const seen = new Set<unknown>();\n",
        [COMPONENT_FILE]: componentWith(overlay)
      },
      never: CLOSED
    });

    async function saves({ file = COMPONENT_FILE, ...save }: Omit<Save, "file"> & Partial<Pick<Save, "file">>) {
      await app.saves({
        file,
        ...save
      });
    }

    try {
      await app.shows(/probe first bound true shown true text one/u);

      await context.test("its text", () => saves({
        from: "text=\"one\"",
        to: "text=\"two\"",
        expected: /probe first bound true shown true text two/u
      }));
      await context.test("the script", () => saves({
        from: "version = \"first\"",
        to: "version = \"second\"",
        expected: /probe second bound true shown true text two/u
      }));
      await context.test("a component written before it", () => saves({
        from: "<StackPanel>",
        to: "<StackPanel>\n  <TextBlock text=\"new\" />",
        expected: /swapped[^]*probe second bound true shown true text two/u
      }));
      await context.test("its place among the components beside it", () => {
        const markup = overlay.markup.replace("text=\"one\"", "text=\"two\"");
        return saves({
          from: `<TextBlock text="new" />\n  ${markup}`,
          to: `${markup}\n  <TextBlock text="new" />`,
          expected: /swapped[^]*probe second bound true shown true text two/u
        });
      });
      await context.test("a prop added inside it, and taken away again", async () => {
        await saves({
          from: "text=\"two\"",
          to: "text=\"two\" opacity={0.5}",
          expected: /probe second bound true shown true text two opacity 0.5/u
        });
        await saves({
          from: " opacity={0.5}",
          to: "",
          expected: /probe second bound true shown true text two opacity 1 /u
        });
      });
      await context.test("a prop and an event added to what it is in", () => saves({
        from: "<StackPanel>",
        to: "<StackPanel spacing={4} onloaded={() => {}}>",
        expected: /swapped[^]*probe second bound true shown true text two/u
      }));
      await context.test("the component around, which gives a new prop", () => saves({
        file: APP_FILE,
        from: "<Calendar />",
        to: "<Calendar note=\"given\" />",
        expected: /probe second bound true shown true text two opacity 1 note given/u
      }));
      await context.test("a version that throws at its root, and one that throws inside the overlay", async () => {
        await saves({
          from: "</StackPanel>",
          to: "  <Missing />\n</StackPanel>",
          expected: /could not mount[^]*probe second bound true shown true text two/u
        });
        await saves({
          from: "  <Missing />\n</StackPanel>",
          to: "</StackPanel>",
          expected: /probe second bound true shown true text two/u
        });
        await saves({
          from: "<TextBlock text=\"two\"",
          to: "<Missing /><TextBlock text=\"two\"",
          expected: /could not mount[^]*probe second bound true shown true text two/u
        });
      });
      await context.test("the good version after those", () => saves({
        from: "<Missing /><TextBlock text=\"two\"",
        to: "<TextBlock text=\"three\"",
        expected: /probe second bound true shown true text three/u
      }));
      await context.test("the component around: its text, its script, a sibling, a broken save and a good one", async () => {
        const isOn = "probe second bound true shown true text three";
        for (const { from, to, shows } of [
          {
            from: "title one",
            to: "title two",
            shows: "swapped"
          },
          {
            from: "appVersion = \"one\"",
            to: "appVersion = \"two\"",
            shows: "app two"
          },
          {
            from: "<StackPanel>",
            to: "<StackPanel>\n  <TextBlock text=\"new\" />",
            shows: "swapped"
          },
          {
            from: "</StackPanel>",
            to: "<Missing /></StackPanel>",
            shows: "could not mount"
          },
          {
            from: "<Missing /></StackPanel>",
            to: "</StackPanel>",
            shows: "swapped"
          }
        ]) {
          await saves({
            file: APP_FILE,
            from,
            to,
            expected: new RegExp(`${shows}[^]*${isOn}`, "u")
          });
        }
      });
      await context.test("a component in the overlay: its text, its script, a broken save and a good one", async () => {
        for (const { from, to, expected } of [
          {
            from: "day one",
            to: "day two",
            expected: /swapped[^]*day one kept/u
          },
          {
            from: "dayVersion = \"one\"",
            to: "dayVersion = \"two\"",
            expected: /day two kept/u
          },
          {
            from: "<TextBlock text=\"day two\" />",
            to: "<Missing />",
            expected: /could not mount[^]*day two kept/u
          },
          {
            from: "<Missing />",
            to: "<TextBlock text=\"day three\" />",
            expected: /swapped[^]*day two kept/u
          }
        ]) {
          await saves({
            file: DAY_FILE,
            from,
            to,
            expected
          });
        }
      });
    } finally {
      app.stop();
    }
  });
}
