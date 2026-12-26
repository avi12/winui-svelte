<script lang="ts" module>
  // The app's item snippet for keyed-rows.test.ts: its root control is another
  // one when the item changes, as a hot update of a row component makes it.
  export { otherRowOf, rowOf };

  // A list's `item` prop, which a save changes under the rows on screen
  export function heldSnippet<Item>(initial: Item) {
    let snippet = $state.raw(initial);
    return {
      get snippet() {
        return snippet;
      },
      set snippet(next) {
        snippet = next;
      }
    };
  }
</script>

{#snippet rowOf(isAlternate: boolean)}
  {#if isAlternate}
    <fake-border></fake-border>
  {:else}
    <fake-panel></fake-panel>
  {/if}
{/snippet}

{#snippet otherRowOf(_isAlternate: boolean)}
  <fake-border></fake-border>
{/snippet}
