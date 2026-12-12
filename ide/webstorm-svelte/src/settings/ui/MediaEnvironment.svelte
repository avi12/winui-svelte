<script lang="ts">
  import { CheckBox, ComboBox, Label, NumberField, Panel } from "intellij-svelte/components";

  import { THEME_CHOICES } from "#src/settings/destination-labels.ts";
  import { MediaDefault } from "#src/settings/settings-schema.ts";
  import { settings } from "#src/settings/settings-store.ts";

  const themeIndex = $derived(THEME_CHOICES.indexOf($settings.mediaTheme));
</script>

<Panel class="column">
  <Panel class="row">
    <Label>Theme:</Label>
    <ComboBox
      items={THEME_CHOICES}
      onchange={({ selectedIndex }) => settings.set({ mediaTheme: THEME_CHOICES[selectedIndex] ?? $settings.mediaTheme })}
      selectedIndex={themeIndex}
    />
  </Panel>
  <CheckBox
    isSelected={$settings.isMediaReducedMotion}
    onchange={({ isSelected }) => settings.set({ isMediaReducedMotion: isSelected })}
  >
    Reduced motion
  </CheckBox>
  <Panel class="row">
    <Label>Window width in pixels:</Label>
    <NumberField
      max={MediaDefault.MAX_PIXELS}
      min={1}
      oninput={({ value }) => settings.set({ mediaWidth: value })}
      value={$settings.mediaWidth}
    />
    <Label>height:</Label>
    <NumberField
      max={MediaDefault.MAX_PIXELS}
      min={1}
      oninput={({ value }) => settings.set({ mediaHeight: value })}
      value={$settings.mediaHeight}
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
