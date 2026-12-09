<script lang="ts">
  import { Grid } from "#src/components/generated/bindings.js";
  import { registerControls } from "#src/components/runtime.js";
  import { bindDotnetControl } from "./bound-control.ts";
  import type { HostControlProps } from "./host-control-props.ts";
  import { loadedDotnetLibraries } from "#src/dotnet/loading/libraries.js";
  import { elementRef } from "#src/renderer/host/element/element-ref.svelte.js";
  import { onDestroy, untrack } from "svelte";

  // The element the children are drawn in.
  registerControls({ grid: Grid });
  const CONTENT_PROPERTY = "Content";
  const props: HostControlProps = $props();

  const libraries = loadedDotnetLibraries();
  // A rebuilt library (dev server) makes the control again; the children and their state stay.
  let revision = $state(0);
  onDestroy(libraries.onReplaced(() => revision++));

  const control = $derived.by(() => {
    // Read to depend on it; a generated component's type and library are constants.
    void revision;
    return untrack(() => {
      if (props.library !== undefined) {
        libraries.useLibrary(props.library);
      }

      return libraries.create(props.type);
    });
  });
  const binding = $derived(bindDotnetControl(control));
  const container = elementRef<Grid>();

  $effect.pre(() => {
    const current = binding;
    return () => {
      // WinUI allows the Grid one parent, so the old control lets go of it first.
      if (untrack(() => container.current)) {
        current.applyProperties({ [CONTENT_PROPERTY]: null });
      }

      current.dispose();
    };
  });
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
</script>

{#key control}
  <host element={control.element}></host>
{/key}
{#if props.children}
  <inert-content>
    <grid {@attach container.attach}>{@render props.children()}</grid>
  </inert-content>
{/if}
