<script lang="ts">
  import { extra, measured, scene } from "./measured.ts";
  import type { UIElement } from "#winui/microsoft/ui/xaml/UIElement";
  import { control } from "winui-svelte";

  interface Props {
    isGrown: boolean;
  }

  const { isGrown }: Props = $props();

  function clipped(name: string) {
    return control<UIElement>(element => {
      extra({
        name,
        read: () => element.clip?.rect ?? null
      });
    });
  }
</script>

<grid class="cell" {@attach scene("cell")}>
  <border class="box middle" {@attach measured("cell/middle")}></border>
  <border class="box pushed" {@attach measured("cell/pushed")}></border>
  <border class="fit" {@attach measured("cell/fit")}><text-block text="fit"></text-block></border>
  <border class="filled" {@attach measured("cell/filled")}></border>
  <border class="wide" {@attach measured("cell/wide")}></border>
  <border class="least" {@attach measured("cell/least")}><border class="tall"></border></border>
</grid>
<canvas class="cell" {@attach scene("canvas")}>
  <border class="centered" {@attach measured("canvas/centered")}></border>
</canvas>
<border class={["clip", isGrown && "grown"]} {@attach clipped("clip")}><border class="tall"></border></border>

<style>
  .cell {
    justify-self: start;
    width: 200px;
    height: 60px;
  }

  .box {
    width: 50px;
    height: 20px;
  }

  .middle {
    margin: auto;
  }

  .pushed {
    margin-top: 4px;
    margin-right: 0;
    margin-bottom: auto;
    margin-left: auto;
  }

  .fit {
    width: fit-content;
    height: max-content;
  }

  .filled {
    justify-self: center;
    width: stretch;
    height: 10px;
  }

  .wide {
    justify-self: center;
    width: 300px;
    height: 10px;
  }

  .least {
    width: 10px;
    height: 20px;
    min-height: fit-content;
  }

  .tall {
    width: 5px;
    height: 45px;
  }

  .centered {
    position: absolute;
    inset: 0;
    width: 40px;
    height: 20px;
    margin: auto;
  }

  .clip {
    justify-self: start;
    overflow: hidden;
    width: 80px;
    height: 20px;
    border: 2px solid #ff0000;
  }

  .grown {
    height: 30px;
  }
</style>
