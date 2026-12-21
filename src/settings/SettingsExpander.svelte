<script lang="ts">
  import { provideExpander } from "./settings-context.ts";
  import { GLIDE_EASING, GLIDE_MILLISECONDS } from "./settings-motion.ts";
  import type { SettingsExpanderProps } from "./settings-props.ts";
  import SettingsRow from "./SettingsRow.svelte";
  import Border from "#src/components/generated/Border.svelte";
  import Button from "#src/components/generated/Button.svelte";
  import FontIcon from "#src/components/generated/FontIcon.svelte";
  import ScrollViewer from "#src/components/generated/ScrollViewer.svelte";
  import StackPanel from "#src/components/generated/StackPanel.svelte";
  import { easingOf } from "#src/renderer/host/animation/animation-timing.js";
  import { enableElementAnimation } from "#src/renderer/host/animation/element-animation.js";
  import { mediaQuery } from "#src/window/media/media-query.svelte.js";
  import { Tween } from "svelte/motion";

  // A settings card that opens. The header is a button that toggles it; the
  // items sit in a clip whose height glides to theirs every frame, top-anchored,
  // so they are revealed from the top as it opens, covered from the bottom as it
  // closes, and what is below the expander follows: on open and close, and when
  // an item comes or goes. WinUI's Expander is not used: it runs a collapse and
  // an expand of its own, and shows and hides its content, which a glide of the
  // whole card cannot share. The SettingsCards among the items draw flat.
  let { isExpanded = $bindable(false), ...props }: SettingsExpanderProps = $props();
  provideExpander();

  const COLLAPSED_HEIGHT = 0;
  const CHEVRON_DOWN = "ChevronDown";
  const CHEVRON_UP = "ChevronUp";

  // The Tween steps on requestAnimationFrame, which the element animation engine gives
  enableElementAnimation();
  let itemsHeight = $state(0);
  const isMotionReduced = mediaQuery("(prefers-reduced-motion: reduce)");
  const shownHeight = new Tween(COLLAPSED_HEIGHT, { easing: easingOf(GLIDE_EASING) });
  const isClosed = $derived(!isExpanded && shownHeight.current === COLLAPSED_HEIGHT);
  $effect(() => {
    void shownHeight.set(isExpanded ? itemsHeight : COLLAPSED_HEIGHT, {
      duration: isMotionReduced.matches ? 0 : GLIDE_MILLISECONDS
    });
  });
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
      style:display={isClosed ? "none" : undefined}
      class="clip"
      height={shownHeight.current}
      horizontalScrollBarVisibility="Disabled"
      horizontalScrollMode="Disabled"
      verticalScrollBarVisibility="Hidden"
      verticalScrollMode="Disabled"
    >
      <StackPanel
        class="items"
        onsizechanged={sender => {
          itemsHeight = sender.actualHeight;
        }}
      >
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

  .clip {
    justify-self: stretch;
  }

  .items {
    align-self: start;
    justify-self: stretch;
  }
</style>
