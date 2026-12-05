<script lang="ts">
  import { bindDotnetControl } from "./bound-control.ts";
  import type { HostControlProps } from "./host-control-props.ts";
  import { loadedDotnetLibraries } from "./libraries.ts";
  import { onDestroy, untrack } from "svelte";

  const props: HostControlProps = $props();

  // A generated component's type and library are constants.
  const control = untrack(() => {
    const libraries = loadedDotnetLibraries();
    libraries.useLibrary(props.library);
    return libraries.create(props.type);
  });
  const binding = bindDotnetControl(control);

  $effect.pre(() => {
    binding.applyProperties(props.properties);
  });
  $effect.pre(() => {
    binding.applyEvents(props.events);
  });
  onDestroy(binding.dispose);
</script>

<host element={control.element}></host>
