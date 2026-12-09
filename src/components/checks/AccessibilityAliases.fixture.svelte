<script lang="ts">
  // A control with the short accessibility props, alone or beside the long ones.
  import TextBox from "#src/components/generated/TextBox.svelte";

  interface Props {
    isBoth: boolean;
  }

  const props: Props = $props();
</script>

{#if props.isBoth}
  <TextBox
    automationHelpText="Full help"
    automationLiveSetting="Assertive"
    automationName="Full name"
    helpText="Opens the list"
    label="Recent chats"
    live="polite"
  />
{:else}
  <TextBox helpText="Opens the list" label="Recent chats" live="polite" />
{/if}
