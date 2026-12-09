<script lang="ts">
  import { Button, StackPanel, TextBlock } from "winui-svelte/components";

  const VERSION = "first";

  const { onreport }: {
    onreport: (report: object) => void;
  } = $props();

  $effect(() => onreport({
    kind: "mounted",
    version: VERSION
  }));
</script>

<StackPanel
  onsizechanged={sender => onreport({
    kind: "size",
    width: sender.actualWidth,
    height: sender.actualHeight
  })}
>
  <TextBlock text="WinUI in a window of another process" />
  <Button content="Inside a foreign window" />
</StackPanel>
