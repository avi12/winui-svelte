<script lang="ts">
  import FontIcon from "#src/components/generated/FontIcon.svelte";

  // The chevron at the end of a SettingsExpander's header, the one source of
  // that column's width: a SettingsCard that lines up with expanders draws it
  // too, unseen, so its control sits where the expander's does.
  interface Props {
    isExpanded: boolean;
    isPlaceholder?: boolean | undefined;
  }

  const { isExpanded, isPlaceholder = false }: Props = $props();
  const CHEVRON_DOWN = "ChevronDown";
  const CHEVRON_UP = "ChevronUp";
</script>

<FontIcon class="chevron" class:placeholder={isPlaceholder} glyph={isExpanded ? CHEVRON_UP : CHEVRON_DOWN} />

<style>
  .chevron {
    font-size: 12px;
  }

  .placeholder {
    opacity: 0;
  }
</style>
