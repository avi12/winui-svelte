<script lang="ts">
  import { openTile } from "./tile.ts";
  import type { ExampleHost } from "#examples/harness/contract.ts";
  import { allowBorderlessCapture } from "winui-svelte/capture";
  import { Image, ProgressRing, StackPanel, TextBlock, Window } from "winui-svelte/components";
  import type { WindowHandle } from "winui-svelte/components";
  import { displays } from "winui-svelte/devices/display";
  import { setBitmapPixels, writeableBitmapOf } from "winui-svelte/media";
  import { exitApplication } from "winui-svelte/window";
  import { DisplayArea } from "#winui/microsoft/ui/windowing/DisplayArea";
  import { DisplayAreaFallback } from "#winui/microsoft/ui/windowing/DisplayAreaFallback";

  const WINDOW_WIDTH = 560;
  const WINDOW_HEIGHT = 300;
  const TILE = {
    width: 240,
    height: 135
  };
  const CHANNELS = 4;
  const SHOW_MILLISECONDS = 1000;

  const { host }: { host: ExampleHost } = $props();
  // svelte-ignore state_referenced_locally
  const IS_SOFTWARE_RENDERER = host.options["software"] === "true";
  // svelte-ignore state_referenced_locally
  const FIXED_TARGET = Number(host.options["target"] ?? Number.NaN);

  let handle: WindowHandle | undefined = $state();
  let isBorderless = $state(false);
  let labels = $state<Record<string, string>>({});
  const screens = displays();
  let current = new Map<string, (framesPerSecond: number) => void>();

  // The window's own monitor sets the pace: a tile never runs faster than it, nor than its own monitor.
  function paceOf(refreshRate: number) {
    const isFixed = Number.isFinite(FIXED_TARGET);
    if (isFixed) {
      return Math.min(FIXED_TARGET, refreshRate);
    }

    const appWindow = handle?.appWindow;
    const here = appWindow === undefined ? undefined : DisplayArea.getFromWindowId(appWindow.id, DisplayAreaFallback.Nearest).displayId.value;
    const windowRate = screens.areas.find(area => area.id === here)?.refreshRate ?? refreshRate;
    return Math.min(windowRate, refreshRate);
  }

  const blank = new Uint8Array(TILE.width * TILE.height * CHANNELS);
  const tiles = $derived(
    screens.areas.map(area => ({
      id: area.id,
      refreshRate: area.refreshRate,
      source: writeableBitmapOf({
        ...TILE,
        pixels: blank
      })
    }))
  );

  $effect(() => {
    // A capture opened before the user allowed it keeps its border: opened again once they have
    void isBorderless;
    // Windows composes a capture as often as the fastest monitor, so a tile is capped at its own monitor's rate.
    const opened = tiles.map(tile => openTile({
      displayId: tile.id,
      targetFramesPerSecond: paceOf(tile.refreshRate),
      refreshRate: tile.refreshRate,
      isSoftwareRenderer: IS_SOFTWARE_RENDERER,
      size: TILE,
      onFrame: frame => setBitmapPixels({
        source: tile.source,
        ...frame
      })
    }));
    const show = setInterval(() => {
      const shown = opened.map(tile => {
        const { displayId, framesPerSecond, targetFramesPerSecond } = tile.stats();
        return [displayId, `${framesPerSecond.toFixed(1)} of ${targetFramesPerSecond} fps`];
      });
      labels = Object.fromEntries(shown);
    }, SHOW_MILLISECONDS);
    const commands = new Map([
      ["stats", () => host.report({
        kind: "stats",
        isSoftwareRenderer: IS_SOFTWARE_RENDERER,
        tiles: opened.map(tile => tile.stats())
      })],
      ["target", (framesPerSecond: number) => {
        for (const tile of opened) {
          tile.setTargetFramesPerSecond(framesPerSecond);
        }

        host.report({ kind: "target" });
      }]
    ]);
    current = commands;
    return () => {
      clearInterval(show);
      for (const tile of opened) {
        tile.close();
      }
    };
  });

  // svelte-ignore state_referenced_locally
  host.onCommand(command => {
    const name = String(command["cmd"]);
    const isClose = name === "close";
    if (isClose) {
      exitApplication();
      return;
    }

    const isPlace = name === "place";
    if (isPlace) {
      handle?.appWindow.move({
        x: Number(command["x"]),
        y: Number(command["y"])
      });
      host.report({ kind: "placed" });
      return;
    }

    current.get(name)?.(Number(command["framesPerSecond"]));
  });

  // A packaged app's first request waits for the user's answer, so the tiles do not wait for it
  void allowBorderlessCapture().then(isAllowed => {
    isBorderless = isAllowed;
    host.report({ kind: "ready" });
  });
</script>

<Window
  activate={false}
  height={WINDOW_HEIGHT}
  onclosed={exitApplication}
  title="Capture tiles"
  width={WINDOW_WIDTH}
  bind:handle
>
  <StackPanel class="page">
    <ProgressRing isActive={true} />
    <StackPanel class="row">
      {#each tiles as tile (tile.id)}
        <StackPanel>
          <Image style:width="{TILE.width}px" style:height="{TILE.height}px" source={tile.source} />
          <TextBlock>{labels[tile.id.toString()] ?? "starting"}</TextBlock>
        </StackPanel>
      {/each}
    </StackPanel>
  </StackPanel>
</Window>

<style>
  .page {
    gap: 12px;
    padding: 16px;
  }

  .row {
    flex-direction: row;
    gap: 12px;
  }
</style>
