<script lang="ts">
  import { headerSpec, menuNode } from "#src/tray/menu-svelte/menu-node.js";
  import type { TrayMenuHeaderProps } from "#src/tray/menu-svelte/menu-props.js";

  // A caption for the items under it.
  const props: TrayMenuHeaderProps = $props();
</script>

<inert-menu-header {@attach menuNode(() => headerSpec(props))}></inert-menu-header>
