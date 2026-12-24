<script lang="ts">
  import type { ExampleHost } from "#examples/harness/contract.ts";
  import { elementRef } from "winui-svelte";
  import { Border, Button, ScrollViewer as ScrollViewerControl, StackPanel } from "winui-svelte/components";
  import type { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";
  import type { ScrollViewer } from "#winui/microsoft/ui/xaml/controls/ScrollViewer";
  import { InputNonClientPointerSource } from "#winui/microsoft/ui/input/InputNonClientPointerSource";
  import { NonClientRegionKind } from "#winui/microsoft/ui/input/NonClientRegionKind";
  import { VisualTreeHelper } from "#winui/microsoft/ui/xaml/media/VisualTreeHelper";
  import { AutomationProperties } from "#winui/microsoft/ui/xaml/automation/AutomationProperties";

  interface Props {
    // The harness's, handed over once: it never changes.
    host: ExampleHost;
  }

  const ITEM_COUNT = 10;
  const { host }: Props = $props();
  const snapped = elementRef<ScrollViewer>();
  const firstItem = elementRef<FrameworkElement>();
  const padded = elementRef<ScrollViewer>();
  const started = elementRef<ScrollViewer>();
  const linked = elementRef<ScrollViewer>();
  const target = elementRef<FrameworkElement>();
  const margined = elementRef<FrameworkElement>();
  const inertPanel = elementRef<FrameworkElement>();
  const inertButton = elementRef<FrameworkElement>();
  const handle = elementRef<FrameworkElement>();
  const isInert = $state({ value: true });

  const commands = new Map<string, () => Record<string, number | string | boolean | number[]>>([
    ["snap", () => ({
      offset: snapped.current?.verticalOffset ?? -1,
      snaps: snapped.current?.verticalSnapPointsType ?? -1,
      alignment: snapped.current?.verticalSnapPointsAlignment ?? -1,
      isChained: snapped.current?.isVerticalScrollChainingEnabled ?? true,
      bars: snapped.current?.verticalScrollBarVisibility ?? -1,
      ratio: snapped.current?.verticalAnchorRatio ?? -1,
      isAnchor: firstItem.current?.canBeScrollAnchor ?? false
    })],
    ["into-view", () => ({ offset: padded.current?.verticalOffset ?? -1 })],
    ["started", () => ({ offset: started.current?.verticalOffset ?? -1 })],
    ["inert", () => ({
      isHit: inertPanel.current?.isHitTestVisible ?? true,
      isTabStop: inertButton.current?.isTabStop ?? true,
      view: inertButton.current === undefined ? -1 : AutomationProperties.getAccessibilityView(inertButton.current),
      children: inertPanel.current === undefined ? 0 : VisualTreeHelper.getChildrenCount(inertPanel.current)
    })],
    ["drag", () => {
      const root = handle.current?.xamlRoot;
      const isLoaded = root !== undefined;
      const rects = isLoaded ? InputNonClientPointerSource.getForWindowId(root.contentIslandEnvironment.appWindowId).getRegionRects(NonClientRegionKind.Caption) : [];
      return {
        scale: root?.rasterizationScale ?? 1,
        rects: rects.flatMap(({ x, y, width, height }) => [x, y, width, height])
      };
    }]
  ]);
  const actions = new Map<string, () => void>([
    ["snap", () => {
      snapped.current?.changeView(null, 130, null, true);
    }],
    ["into-view", () => target.current?.startBringIntoView()],
    ["margin", () => margined.current?.startBringIntoView()],
    ["enter", () => {
      linked.current?.changeView(null, 25, null, true);
    }],
    ["free", () => {
      isInert.value = false;
    }]
  ]);

  // svelte-ignore state_referenced_locally
  host.onCommand(command => {
    const name = String(command["name"]);
    const isAction = command["cmd"] === "act";
    if (isAction) {
      actions.get(name)?.();
      host.report({
        kind: "act",
        name
      });
    }

    const isQuestion = command["cmd"] === "ask";
    if (isQuestion) {
      host.report({
        kind: "ask",
        name,
        ...commands.get(name)?.()
      });
    }
  });
</script>

<StackPanel class="row">
  <ScrollViewerControl class="scroller snapped" {@attach snapped.attach}>
    <StackPanel>
      {#each Array.from({ length: ITEM_COUNT }, (_unused, i) => i) as i (i)}
        {#if i === 0}
          <Border class="item" {@attach firstItem.attach} />
        {:else}
          <Border class="item" />
        {/if}
      {/each}
    </StackPanel>
  </ScrollViewerControl>
  <ScrollViewerControl class="scroller padded" {@attach padded.attach}>
    <StackPanel>
      {#each Array.from({ length: ITEM_COUNT }, (_unused, i) => i) as i (i)}
        {#if i === 5}
          <Border class="line" {@attach target.attach} />
        {:else if i === 8}
          <Border class="line margined" {@attach margined.attach} />
        {:else}
          <Border class="line" />
        {/if}
      {/each}
    </StackPanel>
  </ScrollViewerControl>
  <ScrollViewerControl class="scroller" {@attach started.attach}>
    <StackPanel>
      <Border class="tall" />
      <Border class="line first" />
      <Border class="tall" />
    </StackPanel>
  </ScrollViewerControl>
  <StackPanel class="panel" class:inert={isInert.value} {@attach inertPanel.attach}>
    <Button {@attach inertButton.attach}>Inside</Button>
  </StackPanel>
  <Border style="window-drag: move;" class="handle" {@attach handle.attach} />
  <ScrollViewerControl class="scroller" {@attach linked.attach}>
    <StackPanel>
      <Border class="gap" />
      <Border class="reveal" />
      <Border class="tall" />
    </StackPanel>
  </ScrollViewerControl>
</StackPanel>

<style>
  .row {
    display: flex;
    flex-direction: row;
    margin-block-start: 10px;
  }

  .scroller {
    align-self: start;
    width: 100px;
    height: 100px;
  }

  .snapped {
    overflow-anchor: auto;
    overscroll-behavior: contain;
    scroll-snap-type: y mandatory;
    scrollbar-color: #ff0000 #00ff00;
    scrollbar-width: none;
  }

  .item {
    height: 50px;
    scroll-snap-align: start;
    background-color: #ffff00;
  }

  .padded {
    scroll-behavior: auto;
    scroll-padding: 0 0 20px;
  }

  .line {
    height: 50px;
    background-color: #ff0000;
  }

  .margined {
    scroll-margin-bottom: 10px;
  }

  .tall {
    height: 300px;
    background-color: #00ff00;
  }

  .first {
    scroll-initial-target: nearest;
  }

  .gap {
    height: 100px;
  }

  @keyframes reveal {
    entry 0% {
      opacity: 0;
      translate: 50% 0;
    }

    entry 100% {
      opacity: 1;
      translate: 0 0;
    }
  }

  /* Comes in from the right as it enters the scroll viewer, over its own height */
  .reveal {
    justify-self: start;
    width: 40px;
    height: 50px;
    background-color: #ffffff;
    animation: reveal linear;
    animation-timeline: view();
  }

  .panel {
    width: 80px;
  }

  .inert {
    interactivity: inert;
  }

  .handle {
    align-self: start;
    width: 60px;
    height: 30px;
    background-color: #ffffff;
  }
</style>
