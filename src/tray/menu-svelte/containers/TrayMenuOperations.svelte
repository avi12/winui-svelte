<script lang="ts">
  import type { TrayMenuOperationsProps } from "#src/tray/menu-svelte/menu-props.js";
  import { operationMenuId } from "#src/tray/menu-svelte/operation-ids.js";
  import TrayMenuItem from "#src/tray/menu-svelte/items/TrayMenuItem.svelte";
  import TrayMenuSubmenu from "./TrayMenuSubmenu.svelte";
  import { progressText } from "#src/progress/operations/progress-text.js";
  import { scopedRegistry } from "#src/progress/operations/scoped-source.js";

  // A submenu with a line per running operation; picking a line cancels it.
  const props: TrayMenuOperationsProps = $props();
  const submenu = $derived.by(() => {
    const { of, group, ...others } = props;
    return others;
  });
  const scoped = $derived(
    scopedRegistry({
      of: props.of,
      group: props.group
    })
  );

  $effect(() => () => scoped.dispose());
</script>

<TrayMenuSubmenu {...submenu}>
  {#each scoped.registry.operations as operation (operation)}
    <TrayMenuItem
      id={operationMenuId(operation)}
      label={() => progressText(operation.snapshot)}
      onselect={() => operation.cancel()}
    />
  {/each}
</TrayMenuSubmenu>
