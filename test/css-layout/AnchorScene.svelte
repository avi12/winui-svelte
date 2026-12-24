<script lang="ts">
  import { measured, scene } from "./measured.ts";
  import type { ScrollViewer } from "#winui/microsoft/ui/xaml/controls/ScrollViewer";
  import { control } from "winui-svelte";

  interface Props {
    step: string;
  }

  const { step }: Props = $props();
  const SCROLLED = 30;
  const GONE = 120;
  let scroller: ScrollViewer | null = null;

  const offsets = new Map([["scrolled", SCROLLED], ["gone", GONE]]);
  $effect(() => {
    scroller?.changeView(null, offsets.get(step) ?? 0, null, true);
  });
</script>

<grid class="stage" {@attach scene("stage")}>
  <scroll-viewer
{@attach control<ScrollViewer>(made => {
    scroller = made;
  })}>
    <stack-panel class="content">
      <border class={["target", step === "low" && "low"]} {@attach measured("stage/target")}></border>
    </stack-panel>
  </scroll-viewer>
  <canvas>
    <border class="tip" {@attach measured("stage/tip")}></border>
    <border class="ring" {@attach measured("stage/ring")}></border>
    <border class="note" {@attach measured("stage/note")}></border>
  </canvas>
</grid>
{#each ["first", "second"] as name (name)}
  <grid class="scope" {@attach scene(name)}>
    <border class="dot"></border>
    <canvas>
      <border class="label" {@attach measured(`${name}/label`)}></border>
    </canvas>
  </grid>
{/each}

<style>
  .scope {
    justify-self: start;
    width: 100px;
    height: 30px;
    anchor-scope: --dot;
  }

  .dot {
    width: 10px;
    height: 10px;
    margin-top: 5px;
    margin-right: auto;
    margin-bottom: auto;
    margin-left: 5px;
    anchor-name: --dot;
  }

  .label {
    position: absolute;
    width: 20px;
    height: 10px;
    position-anchor: --dot;
    position-area: top;
    position-try: --beside;
  }

  @position-try --beside {
    top: anchor(top);
    left: anchor(right);
    margin-left: 4px;
    position-area: none;
  }

  .stage {
    justify-self: start;
    width: 300px;
    height: 120px;
  }

  .content {
    height: 400px;
  }

  .target {
    justify-self: start;
    width: 80px;
    height: 20px;
    margin-top: 40px;
    margin-right: 0;
    margin-bottom: 0;
    margin-left: 100px;
    anchor-name: --target;
  }

  .low {
    margin-top: 90px;
  }

  .tip {
    position: absolute;
    width: 60px;
    height: 30px;
    margin-top: 6px;
    position-anchor: --target;
    position-area: bottom;
    position-try-fallbacks: flip-block;
  }

  .ring {
    position: absolute;
    top: calc(anchor(top) - 2px);
    left: calc(anchor(left) - 2px);
    width: calc(anchor-size(width) + 4px);
    height: calc(anchor-size(height) + 4px);
    position-anchor: --target;
  }

  .note {
    position: absolute;
    top: anchor(--target top);
    right: anchor(--target left);
    width: 20px;
    height: 10px;
  }
</style>
