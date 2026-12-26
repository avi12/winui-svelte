import { Runtime } from "#scripts/consumer/consumer-app.ts";
import type { ConsumerApp } from "#scripts/consumer/consumer-app.ts";
import { helloFile } from "./hello.ts";
import type { Scenario } from "./scenario.ts";
import { setTimeout as sleep } from "node:timers/promises";

// Between a save and the check that nothing closed: WinUI closes a flyout about 100 ms after what closed it
const SETTLE_MILLISECONDS = 1500;
const CLOSED = /flyout closed|flyout \w+ \w+ isOpen false/gu;

const APP = `<script lang="ts">
  import { control } from "winui-svelte";
  import { Button, Flyout, StackPanel, TextBlock } from "winui-svelte/components";

  const PROBE_MILLISECONDS = 100;
  const OPEN_MILLISECONDS = 500;
  const version = "first";
  let isOpen = $state(false);
  let wasOpened = $state(false);
  let inside: { text: string } | undefined;

  $effect(() => {
    const timer = setInterval(() => {
      if (!wasOpened) {
        wasOpened = true;
        setTimeout(() => {
          isOpen = true;
        }, OPEN_MILLISECONDS);
      }

      if (inside) {
        console.log("flyout", version, inside.text, "isOpen", isOpen);
      }
    }, PROBE_MILLISECONDS);
    return () => clearInterval(timer);
  });
</script>

<StackPanel>
  <Button content="Open">
    {#snippet flyout()}
      <Flyout bind:open={isOpen} onclosed={() => console.log("flyout closed")}>
        <TextBlock text="one" {@attach control<{ text: string }>(made => {
          inside = made;
        })} />
      </Flyout>
    {/snippet}
  </Button>
</StackPanel>
`;

function writeApp(app: ConsumerApp) {
  for (const file of ["vite.config.ts", "main.ts"]) {
    app.write({
      file,
      text: helloFile(file)
    });
  }

  app.write({
    file: "App.svelte",
    text: APP
  });
}

/** In 0.2.4 any save of the component that writes a flyout closed it. */
export const overlayStaysOpen: Scenario = {
  name: "an open flyout stays open while the component that writes it is saved",
  // Under Bun a window runs its bundle, which a save does not reach
  runtimes: [Runtime.NODE],
  async run({ app, runtime }) {
    writeApp(app);
    const window = app.start({
      runtime,
      file: "main.ts"
    });
    try {
      await window.shows(/flyout first one isOpen true/u);
      await sleep(SETTLE_MILLISECONDS);
      const closed = window.matches(CLOSED).length;
      for (const { from, to, shown } of [
        {
          from: "text=\"one\"",
          to: "text=\"two\"",
          shown: /flyout first two isOpen true/u
        },
        {
          from: "version = \"first\"",
          to: "version = \"second\"",
          shown: /flyout second two isOpen true/u
        }
      ]) {
        app.edit({
          file: "App.svelte",
          from,
          to
        });
        await window.shows(shown);
        await sleep(SETTLE_MILLISECONDS);
        const hasClosed = window.matches(CLOSED).length > closed;
        if (hasClosed) {
          throw new Error(`the save that shows ${shown} closed the flyout`);
        }
      }
    } finally {
      window.stop();
    }
  }
};
