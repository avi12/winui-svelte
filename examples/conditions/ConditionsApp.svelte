<script lang="ts">
  import type { ExampleHost } from "#examples/harness/contract.ts";
  import { projectAs } from "#winui/lifetime";
  import type { Border as NativeBorder } from "#winui/microsoft/ui/xaml/controls/Border";
  import type { TextBlock as NativeTextBlock } from "#winui/microsoft/ui/xaml/controls/TextBlock";
  import type { ScrollViewer as NativeScrollViewer } from "#winui/microsoft/ui/xaml/controls/ScrollViewer";
  import type { UIElement } from "#winui/microsoft/ui/xaml/UIElement";
  import { AppWindow } from "#winui/microsoft/ui/windowing/AppWindow";
  import { OverlappedPresenter } from "#winui/microsoft/ui/windowing/OverlappedPresenter";
  import { SvelteMap } from "svelte/reactivity";
  import { control, elementRef } from "winui-svelte";
  import {
    Border,
    ScrollViewer,
    StackPanel,
    TextBlock,
    Window
  } from "winui-svelte/components";
  import { exitApplication } from "winui-svelte/window";

  const WINDOW_SIZE = 600;
  const HUNDRED = 100;
  const NARROW = 200;
  const WIDE = 400;
  const VIEWER_HEIGHT = 100;
  const ROWS = ["one", "two", "three", "four"];
  const { host }: { host: ExampleHost } = $props();
  const probes = new SvelteMap<string, UIElement>();
  const viewer = elementRef<NativeScrollViewer>();
  const box = elementRef<NativeBorder>();
  const flags = $state({
    isNote: false,
    isDark: false,
    boxWidth: WIDE
  });
  const plain = elementRef<NativeTextBlock>();
  const fancy = elementRef<NativeTextBlock>();
  const system = elementRef<NativeTextBlock>();
  const packed = elementRef<NativeTextBlock>();

  function probe(name: string) {
    return control<UIElement>(native => {
      probes.set(name, native);
      return () => probes.delete(name);
    });
  }

  function presenter() {
    const windowId = box.current?.xamlRoot.contentIslandEnvironment.appWindowId;
    return windowId === undefined ? null : projectAs(AppWindow.getFromWindowId(windowId).presenter, OverlappedPresenter);
  }

  function scrollTo(offset: number) {
    viewer.current?.changeView(null, offset, null, true);
  }

  const changes = new Map<string, () => void>([
    ["note", () => (flags.isNote = true)],
    ["card", () => (flags.isNote = false)],
    ["dark", () => (flags.isDark = true)],
    ["narrow", () => (flags.boxWidth = NARROW)],
    ["scrollOne", () => scrollTo(VIEWER_HEIGHT)],
    ["scrollEnd", () => scrollTo(VIEWER_HEIGHT * ROWS.length)],
    ["scrollBack", () => scrollTo(0)],
    ["maximize", () => presenter()?.maximize()],
    ["restore", () => presenter()?.restore()]
  ]);

  // svelte-ignore state_referenced_locally
  host.onCommand(command => {
    const name = String(command["cmd"]);
    const isStats = name === "stats";
    if (isStats) {
      host.report({
        kind: "stats",
        ...Object.fromEntries([...probes].map(([probed, native]) => [probed, Math.round(native.opacity * HUNDRED)])),
        isFancy: fancy.current?.desiredSize.width !== plain.current?.desiredSize.width,
        isWebFont: packed.current?.desiredSize.width !== system.current?.desiredSize.width
      });
    }

    changes.get(name)?.();

    const isClose = name === "close";
    if (isClose) {
      exitApplication();
    }
  });
</script>

<Window
  activate={false}
  height={WINDOW_SIZE}
  onclosed={exitApplication}
  placement={{
    x: -8000,
    y: 0
  }}
  title="Conditions example"
  width={WINDOW_SIZE}
>
  <StackPanel>
    <TextBlock class="layered" {@attach probe("layered")} text="layered" />
    <TextBlock class="imported" {@attach probe("imported")} text="imported" />
    <TextBlock class="supported" {@attach probe("supported")} text="supported" />
    <StackPanel orientation="Horizontal">
      <TextBlock class="gabriola" {@attach plain.attach} text="any play" />
      <TextBlock class={["gabriola", "fancy"]} {@attach fancy.attach} text="any play" />
    </StackPanel>
    <StackPanel orientation="Horizontal">
      <TextBlock {@attach system.attach} text="packed" />
      <TextBlock class="packed" {@attach packed.attach} text="packed" />
    </StackPanel>
    <Border class="box" {@attach box.attach} width={flags.boxWidth}>
      <StackPanel>
        <TextBlock class="sized" {@attach probe("sized")} text="sized" />
        <TextBlock class="roomy" {@attach probe("roomy")} text="roomy" />
      </StackPanel>
    </Border>
    <Border class={["kinds", flags.isNote && "note"]}>
      <StackPanel>
        <TextBlock class="kind" {@attach probe("styled")} text="kind" />
      </StackPanel>
    </Border>
    <Border class={["scheme", flags.isDark && "dark"]}>
      <TextBlock class="schemed" {@attach probe("schemed")} text="schemed" />
    </Border>
    <TextBlock class="maximized" {@attach probe("maximized")} text="maximized" />
    <ScrollViewer class="list" {@attach viewer.attach} height={VIEWER_HEIGHT} verticalSnapPointsType="Mandatory">
      <StackPanel>
        {#each ROWS as row (row)}
          <Border class="row" height={VIEWER_HEIGHT}>
            <StackPanel orientation="Horizontal">
              <TextBlock class="cell" {@attach probe(`snapped-${row}`)} text={row} />
              <TextBlock class="more" {@attach probe("more")} text="more" />
              <TextBlock class="back" {@attach probe("back")} text="back" />
              <TextBlock class="down" {@attach probe("down")} text="down" />
            </StackPanel>
          </Border>
        {/each}
      </StackPanel>
    </ScrollViewer>
  </StackPanel>
</Window>

<style>
  @import url("./theme.css");

  @layer app {
    .layered {
      opacity: 0.21;
    }
  }

  @supports (opacity: 1) and (not (float: left)) {
    .supported {
      opacity: 0.22;
    }
  }

  @supports (float: left) {
    .supported {
      float: left;
    }
  }

  .gabriola {
    font-family: Gabriola;
    font-size: 40px;
  }

  .fancy {
    font-family: Gabriola;
    font-variant-alternates: styleset(fancy);
  }

  .box {
    container: box / inline-size;
  }

  @container box (width < 300px) or (width > 9000px) {
    .sized {
      opacity: 0.31;
    }
  }

  @media (--roomy) {
    @container box not (width < 300px) {
      .roomy {
        opacity: 0.32;
      }
    }
  }

  .kinds {
    --kind: card;

    &.note {
      --kind: note;
    }
  }

  @container style(--kind: card) {
    .kind {
      opacity: 0.41;
    }
  }

  @container style(--kind: note) {
    .kind {
      opacity: 0.42;
    }
  }

  .scheme {
    color-scheme: light;

    &.dark {
      color-scheme: dark;
    }
  }

  @media (prefers-color-scheme: dark) {
    .schemed {
      opacity: 0.51;
    }
  }

  @media (--maximized) {
    .maximized {
      opacity: 0.61;
    }
  }

  .list {
    container: list / scroll-state;
  }

  .row {
    container-type: scroll-state;
  }

  @container scroll-state(snapped: y) {
    .cell {
      opacity: 0.71;
    }
  }
</style>
