<script lang="ts">
  import AnchorScene from "./AnchorScene.svelte";
  import BoxScenes from "./BoxScenes.svelte";
  import GridScenes from "./GridScenes.svelte";
  import { measureAll } from "./measured.ts";
  import type { ExampleHost } from "#examples/harness/contract.ts";
  import { Window } from "winui-svelte/components";
  import { exitApplication } from "winui-svelte/window";

  interface Props {
    host: ExampleHost;
  }

  const { host }: Props = $props();
  let step = $state("start");

  // svelte-ignore state_referenced_locally
  host.onCommand(command => {
    const isStep = command["cmd"] === "step";
    if (isStep) {
      step = String(command["step"]);
    }

    const isMeasure = command["cmd"] === "measure";
    if (isMeasure) {
      host.report({
        kind: "measures",
        step,
        measures: measureAll()
      });
    }

    const isClose = command["cmd"] === "close";
    if (isClose) {
      exitApplication();
    }
  });
</script>

<Window height={900} onclosed={exitApplication} title="CSS layout" width={900}>
  <stack-panel>
    <BoxScenes isGrown={step === "grown"} />
    <GridScenes isGrown={step === "grown"} />
    <AnchorScene {step} />
  </stack-panel>
</Window>
