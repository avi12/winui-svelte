<script lang="ts">
  import type { TrayMenuProps } from "#src/tray/menu-svelte/menu-props.js";
  import { useMenuSource } from "#src/tray/menu-svelte/menu-source.js";

  // The root of a menu written as markup, inside a TrayIcon. It draws nothing:
  // the tray reads the lines below it each time the menu opens.
  const { profile, children }: TrayMenuProps = $props();
  const source = useMenuSource();

  function register(node: object) {
    return source?.attach({
      node,
      profile: () => profile
    });
  }
</script>

<inert-menu {@attach register}>
  {@render children?.()}
</inert-menu>
