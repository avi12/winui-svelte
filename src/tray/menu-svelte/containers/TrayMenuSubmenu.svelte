<script lang="ts">
  import { menuNode, submenuSpec } from "#src/tray/menu-svelte/menu-node.js";
  import type { TrayMenuSubmenuProps } from "#src/tray/menu-svelte/menu-props.js";

  // A line that opens the lines written inside it.
  const props: TrayMenuSubmenuProps = $props();
</script>

<inert-menu-submenu {@attach menuNode(() => submenuSpec(props))}>
  {@render props.children()}
</inert-menu-submenu>
