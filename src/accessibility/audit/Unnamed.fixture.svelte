<script lang="ts">
  // A form for headless.test.ts: an icon-only button and an input with no name.
  interface Props {
    isFixed: boolean;
  }

  const props: Props = $props();
</script>

<stack-panel>
  {#if props.isFixed}
    <text-box header="Email"></text-box>
    <button automationName="Save"><font-icon glyph="Save"></font-icon></button>
  {:else}
    <text-box></text-box>
    <button><font-icon glyph="Save"></font-icon></button>
  {/if}
</stack-panel>
