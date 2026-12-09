<script lang="ts">
  import { bindDotnetControl } from "./bound-control.ts";
  import type { HostControlProps } from "./host-control-props.ts";
  import { loadedDotnetLibraries } from "#src/dotnet/loading/libraries.js";
  import { elementRef } from "#src/renderer/host/element/element-ref.svelte.js";
  import type { Grid } from "#winui/microsoft/ui/xaml/controls/Grid";
  import { onDestroy, untrack } from "svelte";

  const CONTENT_PROPERTY = "Content";
  const props: HostControlProps = $props();

  // A generated component's type and library are constants.
  const control = untrack(() => {
    const libraries = loadedDotnetLibraries();
    if (props.library !== undefined) {
      libraries.useLibrary(props.library);
    }

    return libraries.create(props.type);
  });
  const binding = bindDotnetControl(control);
  const container = elementRef<Grid>();

  $effect.pre(() => {
    binding.applyProperties(props.properties);
  });
  $effect.pre(() => {
    binding.applyProperties({
      [CONTENT_PROPERTY]: container.current
    });
  });
  $effect.pre(() => {
    binding.applyEvents(props.events);
  });
  onDestroy(binding.dispose);
</script>

<host element={control.element}></host>
{#if props.children}
  <inert-content>
    <grid {@attach container.attach}>{@render props.children()}</grid>
  </inert-content>
{/if}
