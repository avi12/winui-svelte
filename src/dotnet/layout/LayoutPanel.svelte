<script lang="ts">
  import { onModulesSwapped } from "./on-swap.ts";
  import type { PanelLayout } from "./layout-types.ts";
  import { createLayoutPanel } from "./panel-layout.ts";
  import type { Snippet } from "svelte";
  import { untrack } from "svelte";

  const { layout, children }: {
    readonly layout: PanelLayout;
    readonly children?: Snippet | undefined;
  } = $props();

  const host = untrack(() => createLayoutPanel(layout));

  $effect.pre(() => {
    host.update(layout);
  });
  // The prop is read again: it may be an object a swapped module has just made.
  $effect(() => onModulesSwapped(() => host.update(layout)));
</script>

<host element={host.panel}>{@render children?.()}</host>
