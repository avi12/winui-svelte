<script lang="ts">
// A template saved before its import: the name it uses is not defined yet.
</script>

<fake-panel>
  <fake-text-block>broken</fake-text-block>
  {(globalThis as unknown as { pathIcon: { render: () => string } }).pathIcon.render()}
</fake-panel>
