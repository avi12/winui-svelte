<script lang="ts">
  import type { ExampleCommand, ExampleHost } from "#examples/harness/contract.ts";
  import type { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";
  import { elementRef } from "winui-svelte";
  import { Grid, TextBlock, Window } from "winui-svelte/components";
  import { exitApplication } from "winui-svelte/window";

  const WINDOW_HEIGHT = 400;
  const WINDOW_WIDTH = 560;
  const DAYS_PER_WEEK = 7;
  const DAY_COUNT = 14;
  // The row of the first week, under the weekday names
  const FIRST_DAY_ROW = 2;
  // Where "move" puts the last day: a row no other cell reaches
  const MOVED_ROW = 5;

  interface Props {
    host: ExampleHost;
  }

  const { host }: Props = $props();
  const root = elementRef<FrameworkElement>();
  const cells = Array.from({ length: DAY_COUNT }, () => elementRef<FrameworkElement>());
  let lastRow = $state(Math.floor((DAY_COUNT - 1) / DAYS_PER_WEEK) + FIRST_DAY_ROW);

  function rowOf(iDay: number) {
    const isLast = iDay === DAY_COUNT - 1;
    if (isLast) {
      return lastRow;
    }

    return Math.floor(iDay / DAYS_PER_WEEK) + FIRST_DAY_ROW;
  }

  // Where each day's cell starts, down the grid
  function tops() {
    const { current } = root;
    return cells.map(cell => {
      const isMissing = cell.current === undefined || current === undefined;
      if (isMissing) {
        return -1;
      }

      return cell.current.transformToVisual(current).transformPoint({
        x: 0,
        y: 0
      }).y;
    });
  }

  const commands = new Map<string, (command: ExampleCommand) => void>([
    ["stats", () => host.report({
      kind: "stats",
      tops: tops()
    })],
    ["move", () => {
      lastRow = MOVED_ROW;
      host.report({ kind: "moved" });
    }],
    ["close", () => exitApplication()]
  ]);
  // svelte-ignore state_referenced_locally
  host.onCommand(command => commands.get(String(command["cmd"]))?.(command));
</script>

<Window height={WINDOW_HEIGHT} onclosed={exitApplication} title="Implicit grid example" width={WINDOW_WIDTH}>
  <Grid class="days" {@attach root.attach}>
    {#each Array.from({ length: DAYS_PER_WEEK }, (_, iDay) => iDay) as iDay (iDay)}
      <TextBlock style:grid-column={iDay + 1}>Day {iDay + 1}</TextBlock>
    {/each}
    {#each cells as cell, iDay (iDay)}
      <TextBlock style:grid-column={(iDay % DAYS_PER_WEEK) + 1} style:grid-row={rowOf(iDay)} {@attach cell.attach}>{iDay + 1}</TextBlock>
    {/each}
  </Grid>
</Window>

<style>
  .days {
    grid-template-columns: repeat(7, 64px);
    row-gap: 4px;
    column-gap: 4px;
  }
</style>
