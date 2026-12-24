<script lang="ts">
  import "./functions.css";
  import type { ExampleHost } from "#examples/harness/contract.ts";
  import type { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";
  import { SvelteMap } from "svelte/reactivity";
  import { control } from "winui-svelte";
  import { Window } from "winui-svelte/components";
  import { exitApplication } from "winui-svelte/window";

  interface Props {
    host: ExampleHost;
  }

  const { host }: Props = $props();

  let isWide = $state(false);
  const elements = new SvelteMap<string, FrameworkElement>();

  function remember(name: string) {
    return control<FrameworkElement>(native => {
      elements.set(name, native);
    });
  }

  // svelte-ignore state_referenced_locally
  host.onCommand(command => {
    const isSizes = command["cmd"] === "sizes";
    if (isSizes) {
      host.report({
        kind: "sizes",
        sizes: Object.fromEntries(
          elements.entries().map(([name, element]) => [name, {
            width: element.width,
            opacity: element.opacity,
            left: element.margin.left
          }])
        )
      });
    }

    const isWidening = command["cmd"] === "widen";
    if (isWidening) {
      isWide = true;
    }

    const isClose = command["cmd"] === "close";
    if (isClose) {
      exitApplication();
    }
  });
</script>

<Window height={600} onclosed={exitApplication} title="CSS functions" width={420}>
  <stack-panel class="card">
    <border class="math" {@attach remember("math")}></border>
    <border class="own" {@attach remember("own")}></border>
    <border class="own large" {@attach remember("large")}></border>
    <border class="inherited" {@attach remember("inherited")}></border>
    <border class="called" {@attach remember("called")}></border>
    <border class="chosen" {@attach remember("chosen")}></border>
    <border class="written" {@attach remember("written")} data-width="77"></border>
    <border class="sized given-back" {@attach remember("givenBack")}></border>
    <border class="sized layered" {@attach remember("layered")}></border>
    <border class={["toggled", isWide && "wide"]} {@attach remember("toggled")}></border>
    <stack-panel>
      <border class="item" {@attach remember("first")}></border>
      <border class="item" {@attach remember("second")}></border>
      <border class="item" {@attach remember("third")}></border>
    </stack-panel>
  </stack-panel>
</Window>

<style>
  @layer base, theme;

  :root {
    --unit: 4px;
  }

  .card {
    --card-width: 130px;
  }

  .math {
    width: calc(round(up, 101px, 25px) + 10px * sin(90deg));
    margin-left: env(titlebar-area-x, 6px);
    opacity: calc(1 / 4);
  }

  .own {
    --own-width: 120px;

    width: var(--own-width);
    margin-left: calc(var(--unit) * 2);
  }

  .large {
    --own-width: 220px;
  }

  .inherited {
    width: var(--card-width);
  }

  .called {
    width: --twice(45px);
  }

  .chosen {
    width: if(media(width > 99999px): 1px; supports(width: 1px): 66px; else: 2px);
  }

  .written {
    width: attr(data-width px, 1px);
  }

  .toggled {
    width: calc(var(--unit) * 10);
  }

  .wide {
    --unit: 9px;
  }

  @layer base {
    .sized {
      width: 50px;
      opacity: 0.5;
    }
  }

  @layer theme {
    .sized {
      width: 60px;
    }

    .layered {
      width: revert-layer;
    }

    .given-back {
      width: unset;
      opacity: initial;
    }
  }

  .item {
    width: calc(10px * sibling-index());
    margin-left: calc(9px / sibling-count());
  }
</style>
