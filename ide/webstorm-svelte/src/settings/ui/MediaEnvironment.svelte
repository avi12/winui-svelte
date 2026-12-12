<script lang="ts">
  import { CheckBox, ComboBox, Label, NumberField, Panel } from "intellij-svelte/components";

  import { THEME_CHOICES } from "#src/settings/destination-labels.ts";
  import { MediaDefault } from "#src/settings/settings-schema.ts";
  import type { WinuiSettings } from "#src/settings/settings-schema.ts";

  const { draft }: { draft: WinuiSettings } = $props();
  const themeIndex = $derived(THEME_CHOICES.indexOf(draft.mediaTheme));
</script>

<Panel class="column">
  <Panel class="row">
    <Label>Theme:</Label>
    <ComboBox
      items={THEME_CHOICES}
      onchange={({ selectedIndex }) => draft.mediaTheme = THEME_CHOICES[selectedIndex] ?? draft.mediaTheme}
      selectedIndex={themeIndex}
    />
  </Panel>
  <CheckBox
    isSelected={draft.isMediaReducedMotion}
    onchange={({ isSelected }) => draft.isMediaReducedMotion = isSelected}
  >
    Reduced motion
  </CheckBox>
  <Panel class="row">
    <Label>Window width in pixels:</Label>
    <NumberField
      max={MediaDefault.MAX_PIXELS}
      min={1}
      oninput={({ value }) => draft.mediaWidth = value}
      value={draft.mediaWidth}
    />
    <Label>height:</Label>
    <NumberField
      max={MediaDefault.MAX_PIXELS}
      min={1}
      oninput={({ value }) => draft.mediaHeight = value}
      value={draft.mediaHeight}
    />
  </Panel>
</Panel>

<style>
  .column {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .row {
    display: flex;
    gap: 8px;
  }
</style>
