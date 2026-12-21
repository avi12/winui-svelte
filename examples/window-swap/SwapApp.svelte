<script lang="ts">
  import SwapWindow from "./SwapWindow.svelte";
  import type { ExampleHost } from "#examples/harness/contract.ts";
  import { flush } from "winui-svelte";
  import type { WindowHandle } from "winui-svelte/components";

  const { host }: { host: ExampleHost } = $props();

  let generation = $state(0);
  let handle: WindowHandle | undefined = $state();
  let isSwapAsked = false;

  // Each generation's window reports once its content's rise has finished (or
  // never did); a swap is answered then
  function onrisen(isFinished: boolean) {
    if (!isSwapAsked) {
      return;
    }

    isSwapAsked = false;
    host.report({
      kind: "swapped",
      generation,
      isVisible: handle?.appWindow.isVisible ?? false,
      isRisen: isFinished
    });
  }

  // svelte-ignore state_referenced_locally
  host.onCommand(command => {
    const name = String(command["cmd"]);
    if (name === "swap") {
      isSwapAsked = true;
      generation += 1;
      flush();
      return;
    }

    if (name === "close") {
      handle?.close();
    }

    host.report({
      kind: "info",
      generation,
      isVisible: handle?.appWindow?.isVisible ?? false
    });
  });
</script>

{#key generation}
  <SwapWindow {onrisen} bind:handle />
{/key}
