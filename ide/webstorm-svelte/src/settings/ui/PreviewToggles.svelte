<script lang="ts">
  import { CheckBox, Panel } from "intellij-svelte/components";

  import { PREVIEW_DESCRIPTIONS, PreviewSwitch } from "#src/settings/preview-switch.ts";
  import type { WinuiSettings } from "#src/settings/settings-schema.ts";

  const { draft }: { draft: WinuiSettings } = $props();
  const previews = Object.values(PreviewSwitch);

  function toggle({ preview, isSelected }: { preview: PreviewSwitch; isSelected: boolean }) {
    const others = draft.disabledPreviews.filter(disabled => disabled !== preview);
    draft.disabledPreviews = isSelected ? others : [...others, preview];
  }
</script>

<Panel class="column">
  {#each previews as preview (preview)}
    <CheckBox
      isSelected={!draft.disabledPreviews.includes(preview)}
      onchange={({ isSelected }) => toggle({ preview, isSelected })}
    >
      {PREVIEW_DESCRIPTIONS[preview].label}
    </CheckBox>
  {/each}
</Panel>

<style>
  .column {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
</style>
