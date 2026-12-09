<script lang="ts">
  import { diagonal, rows } from "./layouts.ts";
  import { AutomationPeer, AutomationRole } from "winui-svelte/accessibility/peer";
  import { Border, ItemsRepeater, ScrollViewer, StackPanel, TextBlock } from "winui-svelte/components";
  import { LayoutPanel, virtualLayout } from "winui-svelte/dotnet/layout";

  const ROWS = 1000;
  const numbers = Array.from({ length: ROWS }, (_, i) => i);
  let volume = $state("40");
</script>

<StackPanel>
  <LayoutPanel layout={diagonal}>
    <Border height={10} width={30} />
    <Border height={10} width={30} />
  </LayoutPanel>
  <ScrollViewer height={100}>
    <ItemsRepeater {@attach virtualLayout(rows)} items={numbers} key={value => String(value)}>
      {#snippet item(value: number)}
        <TextBlock>{value}</TextBlock>
      {/snippet}
    </ItemsRepeater>
  </ScrollViewer>
  <AutomationPeer
    name="Volume"
    automationId="volume"
    oninvoke={() => globalThis.reportToTest?.({ kind: "invoked" })}
    onvaluechange={next => volume = next}
    role={AutomationRole.SLIDER}
    value={volume}
  >
    <Border height={20} width={100} />
  </AutomationPeer>
</StackPanel>
