<script lang="ts">
  import ScrollingStage from "./ScrollingStage.svelte";
  import TransformStage from "./TransformStage.svelte";
  import type { ExampleHost } from "#examples/harness/contract.ts";
  import { Grid, Window } from "winui-svelte/components";
  import { exitApplication } from "winui-svelte/window";

  const WINDOW_HEIGHT = 480;
  const WINDOW_WIDTH = 640;

  interface Props {
    // The harness's, handed over once: it never changes.
    host: ExampleHost;
  }

  const { host }: Props = $props();
  let stage = $state("transform");

  // svelte-ignore state_referenced_locally
  host.onCommand(command => {
    const isClosing = command["cmd"] === "close";
    if (isClosing) {
      exitApplication();
      return;
    }

    const isStage = command["cmd"] === "stage";
    if (isStage) {
      stage = String(command["name"]);
      host.report({
        kind: "stage",
        name: stage
      });
    }
  });
</script>

<Window
  activate={false}
  height={WINDOW_HEIGHT}
  onclosed={exitApplication}
  placement={{
    x: -8000,
    y: 0
  }}
  title="CSS motion example"
  width={WINDOW_WIDTH}
>
  <Grid class="stage">
    {#if stage === "transform"}
      <TransformStage {host} />
    {:else}
      <ScrollingStage {host} />
    {/if}
  </Grid>
</Window>

<style>
  .stage {
    background-color: #336699;
  }
</style>
