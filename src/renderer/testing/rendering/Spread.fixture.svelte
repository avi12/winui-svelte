<script lang="ts">
  // For styling-error.test.ts: an element given its look only through a spread, so this file never names it
  const { attributes }: { attributes: Record<string, string> } = $props();
</script>

<fake-panel {...attributes}></fake-panel>
