<script lang="ts">
  import { provideExpander } from "./settings-context.ts";
  import type { SettingsExpanderProps } from "./settings-props.ts";
  import SettingsRow from "./SettingsRow.svelte";
  import Border from "#src/components/generated/Border.svelte";
  import Button from "#src/components/generated/Button.svelte";
  import FontIcon from "#src/components/generated/FontIcon.svelte";
  import ScrollViewer from "#src/components/generated/ScrollViewer.svelte";
  import StackPanel from "#src/components/generated/StackPanel.svelte";

  // A settings card that opens. The header is a button that toggles it; the
  // items sit in a clip whose height glides (CSS: interpolate-size and a height
  // transition) between 0 and theirs, top-anchored, so they are revealed from
  // the top as it opens, covered from the bottom as it closes, and what is below
  // the expander follows every frame: on open and close, and when an item comes
  // or goes. WinUI's Expander is not used: it runs a collapse and
  // an expand of its own, and shows and hides its content, which a glide of the
  // whole card cannot share. The SettingsCards among the items draw flat.
  let { isExpanded = $bindable(false), ...props }: SettingsExpanderProps = $props();
  provideExpander();

  const CHEVRON_DOWN = "ChevronDown";
  const CHEVRON_UP = "ChevronUp";
</script>

{#snippet chevron()}
  <FontIcon class="chevron" glyph={isExpanded ? CHEVRON_UP : CHEVRON_DOWN} />
{/snippet}

<Border class="expander">
  <StackPanel>
    <Button
      class="header"
      automationHelpText={props.description ?? ""}
      automationId={props.automationId ?? ""}
      automationName={props.header}
      onclick={() => {
        isExpanded = !isExpanded;
      }}
    >
      <SettingsRow description={props.description} end={chevron} header={props.header} headerIcon={props.headerIcon}>
        {@render props.children?.()}
      </SettingsRow>
    </Button>
    <!-- Hidden bars, not disabled ones, so the items are measured at their own height, never at the clip's -->
    <ScrollViewer
      class="clip"
      class:closed={!isExpanded}
      horizontalScrollBarVisibility="Disabled"
      horizontalScrollMode="Disabled"
      verticalScrollBarVisibility="Hidden"
      verticalScrollMode="Disabled"
    >
      <StackPanel class="items">
        {@render props.items?.()}
      </StackPanel>
    </ScrollViewer>
  </StackPanel>
</Border>

<style>
  .expander {
    justify-self: stretch;
    border-color: var(--card-stroke-color-default);
    border-width: 1px;
    border-radius: 4px;
    background-color: var(--card-background-fill-color-default);
  }

  .header {
    justify-content: stretch;
    justify-self: stretch;
    min-height: 68px;
    padding: 12px 16px;
    border-width: 0;
    background-color: transparent;
  }

  .chevron {
    font-size: 12px;
  }

  /* The one home of the expander's glide: its curve and duration */
  .clip {
    justify-self: stretch;
    height: auto;
    transition:
      height 260ms cubic-bezier(0.16, 1, 0.3, 1),
      visibility 260ms allow-discrete;
    interpolate-size: allow-keywords;

    @media (prefers-reduced-motion: reduce) {
      transition: none;
    }
  }

  /* Hidden once shut, so the items leave the tab order and UI Automation */
  .closed {
    height: 0;
    visibility: hidden;
  }

  .items {
    align-self: start;
    justify-self: stretch;
  }
</style>
