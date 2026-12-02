<script lang="ts">
  // A form of the generated components for headless.test.ts.
  import Button from "#src/components/generated/Button.svelte";
  import TextBox from "#src/components/generated/TextBox.svelte";

  interface Props {
    isFixed: boolean;
  }

  const props: Props = $props();
</script>

{#if props.isFixed}
  <TextBox placeholderText="Email" />
  <Button automationName="Save" />
{:else}
  <TextBox />
  <Button />
{/if}
