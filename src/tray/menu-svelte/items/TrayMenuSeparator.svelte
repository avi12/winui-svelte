<script lang="ts">
  import { menuNode, separatorSpec } from "#src/tray/menu-svelte/menu-node.js";
  import type { TrayMenuSeparatorProps } from "#src/tray/menu-svelte/menu-props.js";

  // A line between groups of items.
  const props: TrayMenuSeparatorProps = $props();
</script>

<inert-menu-separator {@attach menuNode(() => separatorSpec(props))}></inert-menu-separator>
