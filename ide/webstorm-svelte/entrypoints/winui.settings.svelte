<script lang="ts" module>
  import { defineSettingsPage, SettingsParent } from "intellij-svelte/entrypoints";

  export const settingsPage = defineSettingsPage({
    title: "winui-svelte",
    parent: SettingsParent.EDITOR,
    isProjectLevel: true,
    searchableKeywords: ["winui", "WinUI 3", "glyph", "icons", "fonts", "previews", "convert to CSS", "pictures"],
    hasApplyButton: true
  });
</script>

<script lang="ts">
  import { refreshProviders } from "intellij-svelte/ide";
  import { CheckBox, ComboBox, Label, Panel } from "intellij-svelte/components";
  import { useApplyButton } from "intellij-svelte/settings";

  import { DESTINATION_CHOICES } from "#src/settings/destination-labels.ts";
  import { settings } from "#src/settings/settings-store.ts";
  import MediaEnvironment from "#src/settings/ui/MediaEnvironment.svelte";
  import PreviewToggles from "#src/settings/ui/PreviewToggles.svelte";

  // The page holds its changes until Apply or OK
  const draft = $state({ ...$settings });
  const { setModified } = useApplyButton({
    onApply: () => settings.set({ ...draft })
  });

  $effect(() => {
    setModified(JSON.stringify(draft) !== JSON.stringify($settings));
  });

  $effect(() => {
    void $settings;
    void refreshProviders();
  });

  const destinationIndex = $derived(DESTINATION_CHOICES.findIndex(({ value }) => value === draft.destination));
</script>

<Panel class="page">
  <Label>Applies to projects whose package.json lists winui-svelte as a dependency</Label>
  <Panel class="row">
    <Label>Where converted CSS goes:</Label>
    <ComboBox
      items={DESTINATION_CHOICES.map(({ label }) => label)}
      onchange={({ selectedIndex }) => draft.destination = DESTINATION_CHOICES[selectedIndex]?.value ?? draft.destination}
      selectedIndex={destinationIndex}
    />
  </Panel>
  <CheckBox
    isSelected={draft.isResourceHintsEnabled}
    onchange={({ isSelected }) => draft.isResourceHintsEnabled = isSelected}
  >
    Complete and preview WinUI resources written as var(--name)
  </CheckBox>
  <Label isBold>CSS and layout previews</Label>
  <PreviewToggles {draft} />
  <Label isBold>Remote pictures</Label>
  <CheckBox
    isSelected={draft.isRemotePicturesEnabled}
    onchange={({ isSelected }) => draft.isRemotePicturesEnabled = isSelected}
  >
    Preview remote pictures (fetched in the background, with a timeout, a size cap and a disk cache; trusted projects only)
  </CheckBox>
  <Label isBold>Environment the media query answer assumes</Label>
  <MediaEnvironment {draft} />
</Panel>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 12px;
  }

  .row {
    display: flex;
    gap: 8px;
  }
</style>
