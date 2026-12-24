<script lang="ts">
  import type { ExampleHost } from "#examples/harness/contract.ts";
  import type { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";
  import { elementRef } from "winui-svelte";
  import { Border, Canvas, Grid } from "winui-svelte/components";

  interface Props {
    // The harness's, handed over once: it never changes.
    host: ExampleHost;
  }

  const { host }: Props = $props();
  const root = elementRef<FrameworkElement>();
  const isFlipped = $state({ value: false });

  // svelte-ignore state_referenced_locally
  host.onCommand(command => {
    const isStats = command["cmd"] === "stats";
    if (isStats) {
      host.report({
        kind: "stats",
        scale: root.current?.xamlRoot?.rasterizationScale ?? 1
      });
    }

    const isFlip = command["cmd"] === "flip";
    if (isFlip) {
      isFlipped.value = command["on"] === true;
      host.report({ kind: "flip" });
    }
  });
</script>

<!-- Each cell is 100 by 100 with an 80 by 80 card in it, red on the left half and yellow on the right -->
<Canvas class="cells" {@attach root.attach}>
  <Canvas class="cell c0"><Grid class="card turned"><Border class="half" /></Grid></Canvas>
  <Canvas class="cell c1 staged"><Grid class="card turned"><Border class="half" /></Grid></Canvas>
  <Canvas class="cell c2"><Grid class="card listed"><Border class="half" /></Grid></Canvas>
  <Canvas class="cell c3"><Grid class="card moved"><Border class="half" /></Grid></Canvas>
  <Canvas class="cell c4"><Grid class="card hidden"><Border class="half" /></Grid></Canvas>
  <Canvas class="cell c5"><Border class="dot on-path" /></Canvas>
  <Canvas class="cell c6"><Border class="dot along-path" /></Canvas>
  <Canvas class="cell c7"><Grid class="card flip" class:flipped={isFlipped.value}><Border class="half" /></Grid></Canvas>
  <Canvas class="cell c8"><Grid class="card spinning"><Border class="half" /></Grid></Canvas>
  <Canvas class="cell c9"><Grid class="card mixed"><Border class="half" /></Grid></Canvas>
  <Canvas class="cell c10"><Grid class="card face" class:flipped={isFlipped.value}><Border class="half" /></Grid></Canvas>
  <Canvas class="cell c11"><Grid class="card sliding"><Border class="half" /></Grid></Canvas>
  <Canvas class="cell c12"><Grid class="card eased" class:flipped={isFlipped.value}><Border class="half" /></Grid></Canvas>
  <Canvas class="cell c13"><Grid class="card added"><Border class="half" /></Grid></Canvas>
</Canvas>

<style>
  .cell {
    width: 100px;
    height: 100px;
    background-color: #224466;
  }

  .c0 {
    margin: 10px;
  }

  .c1 {
    margin: 10px 120px;
  }

  .c2 {
    margin: 10px 230px;
  }

  .c3 {
    margin: 10px 340px;
  }

  .c4 {
    margin: 120px 10px;
  }

  .c5 {
    margin: 120px;
  }

  .c6 {
    margin: 120px 230px;
  }

  .c7 {
    margin: 120px 340px;
  }

  .c8 {
    margin: 230px 10px;
  }

  .c9 {
    margin: 230px 120px;
  }

  .c10 {
    margin: 230px;
  }

  .c11 {
    margin: 230px 340px;
  }

  .c12 {
    margin: 120px 450px;
  }

  .c13 {
    margin: 10px 450px;
  }

  .card {
    position: absolute;
    top: 10px;
    left: 10px;
    width: 80px;
    height: 80px;
    background-color: #ffff00;
  }

  .half {
    justify-self: start;
    width: 40px;
    background-color: #ff0000;
  }

  /* An axis named: half as wide, about the middle */
  .turned {
    rotate: y 60deg;
  }

  .staged {
    perspective: 150px;
  }

  .listed {
    transform: perspective(150px) rotateX(45deg);
  }

  /* A quarter of its own size to the right and down */
  .moved {
    translate: 25% 25%;
  }

  .hidden {
    backface-visibility: hidden;
    transform: rotateY(180deg);
  }

  .dot {
    width: 20px;
    height: 20px;
    background-color: #ffff00;
  }

  /* Halfway along the top and the right side: the top right corner of the cell */
  .on-path {
    offset-path: polygon(0 0, 100% 0, 100% 100%);
    offset-distance: 100px;
    offset-rotate: 0deg;
  }

  @keyframes travel {
    to {
      offset-distance: 100%;
    }
  }

  .along-path {
    animation: travel 100ms linear forwards;
    offset-path: path("M 0 50 H 100");
  }

  .flip {
    transition: transform 300ms;

    &.flipped {
      transform: rotateY(180deg);
    }
  }

  @keyframes spin {
    from {
      transform: rotateY(60deg);
    }

    to {
      transform: rotateY(60deg);
    }
  }

  .spinning {
    animation: spin 1000ms linear infinite;
  }

  .mixed {
    scale: 0.5;
    transform: rotate(90deg);
  }

  .face {
    transition: transform 200ms ease-out;
    backface-visibility: hidden;

    &.flipped {
      transform: rotateY(180deg);
    }
  }

  @keyframes slide {
    from {
      translate: 50% 0;
    }

    to {
      translate: 50% 0;
    }
  }

  .sliding {
    animation: slide 1000ms linear infinite;
  }

  /* Halfway at once, and there for half a minute */
  .eased {
    transition: translate 60000ms steps(2, start);

    &.flipped {
      translate: 40px 0;
    }
  }

  @keyframes lift {
    from {
      transform: translateX(10px);
    }

    to {
      transform: translateX(10px);
    }
  }

  /* 20 of its own and 10 of the animation's */
  .added {
    transform: translateX(20px);
    animation: lift 1000ms linear infinite;
    animation-composition: add;
  }
</style>
