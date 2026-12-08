<script lang="ts">
  // A form for headless.test.ts: an icon-only button and an input with no name.
  interface Props {
    isFixed: boolean;
  }

  const props: Props = $props();
  const saveName = { automationName: "Save" };
  const noName = {};
</script>

<stack-panel>
  {#if props.isFixed}
    <text-box header="Email"></text-box>
    <button {...saveName}><font-icon glyph="Save"></font-icon></button>
  {:else}
    <text-box></text-box>
    <button {...noName}><font-icon glyph="Save"></font-icon></button>
  {/if}
</stack-panel>
