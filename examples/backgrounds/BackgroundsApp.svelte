<script lang="ts">
  import type { ExampleHost } from "#examples/harness/contract.ts";
  import type { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";
  import { elementRef } from "winui-svelte";
  import { Border, Grid, TextBlock, Window } from "winui-svelte/components";
  import { exitApplication } from "winui-svelte/window";

  const WINDOW_HEIGHT = 360;
  const WINDOW_WIDTH = 480;

  interface Props {
    // The harness's, handed over once: it never changes.
    host: ExampleHost;
  }

  const { host }: Props = $props();
  const stage = elementRef<FrameworkElement>();
  let targetClass = $state("");
  const commands = new Map<string, (command: Record<string, unknown>) => void>([
    ["stats", () => host.report({
      kind: "stats",
      scale: stage.current?.xamlRoot?.rasterizationScale ?? 1
    })],
    ["set", command => {
      targetClass = String(command["class"]);
      host.report({
        kind: "set",
        targetClass
      });
    }],
    ["close", () => exitApplication()]
  ]);
  // svelte-ignore state_referenced_locally
  host.onCommand(command => commands.get(String(command["cmd"]))?.(command));
</script>

<Window
  activate={false}
  height={WINDOW_HEIGHT}
  onclosed={exitApplication}
  placement={{
    x: -8000,
    y: 0
  }}
  title="Backgrounds example"
  width={WINDOW_WIDTH}
>
  <Grid class="bg-stage" {@attach stage.attach}>
    <Border class="bg-target {targetClass}" />
    <TextBlock class="bg-text" text="████████" />
  </Grid>
</Window>

<style>
  /* quadrants.png is 20 by 10: #ff0000, lime over #0000ff, #ffff00 */
  .bg-stage {
    width: 480px;
    height: 330px;
    background-color: #808080;
  }

  .bg-target {
    align-self: start;
    justify-self: start;
    width: 200px;
    height: 100px;
    margin: 20px;
  }

  .bg-target.tiles {
    background-image: url("./quadrants.png");
  }

  .bg-target.stretched {
    background: url("./quadrants.png") 0 0 / 100% 100%;
  }

  .bg-target.corner {
    background: url("./quadrants.png") right 10px bottom 10px no-repeat;
  }

  .bg-target.vector {
    background: url("./quadrants.svg") center / cover;
  }

  .bg-target.over-color {
    background: #000080 url("./quadrants.png") center / 100px auto no-repeat;
  }

  .bg-target.shaded {
    background: linear-gradient(rgb(0 0 0 / 0.5), rgb(0 0 0 / 0.5)), url("./quadrants.png") 0 0 / 100% 100%;
  }

  .bg-target.multiplied {
    background: linear-gradient(#ffff00, #ffff00), url("./quadrants.png") 0 0 / 100% 100%;
    background-blend-mode: multiply;
  }

  .bg-target.board {
    background: conic-gradient(#000000 25%, #ffffff 0 50%, #000000 0 75%, #ffffff 0) 0 0 / 40px 40px;
  }

  .bg-target.inside {
    padding: 20px;
    background-color: #ff0000;
    background-clip: content-box;
  }

  .bg-target.rainbow {
    background-image: linear-gradient(to right in hsl longer hue, #ff0000, #ff0000);
  }

  .bg-target.wide-gamut {
    background-color: color(display-p3 1 0 0);
  }

  .bg-target.contrast {
    background-color: contrast-color(#ffff00);
  }

  .bg-text {
    align-self: end;
    justify-self: start;
    margin: 20px;
    background-image: linear-gradient(to right, #ff0000 50%, #0000ff 50%);
    background-clip: text;
    color: transparent;
    font-size: 30px;
  }
</style>
