<script lang="ts">
  import { measured, scene } from "./measured.ts";

  interface Props {
    isGrown: boolean;
  }

  const { isGrown }: Props = $props();
  const cards = $derived.by(() => {
    if (isGrown) {
      return ["zero", "one", "two", "three"];
    }

    return ["one", "two", "three"];
  });
</script>

<grid class="page" {@attach scene("page")}>
  <border class="head" {@attach measured("page/head")}></border>
  <border class="side" {@attach measured("page/side")}></border>
  <border class="main" {@attach measured("page/main")}></border>
</grid>
<grid class="flow" {@attach scene("flow")}>
  <border {@attach measured("flow/first")}></border>
  <border class="double" {@attach measured("flow/second")}></border>
  <border {@attach measured("flow/third")}></border>
</grid>
<grid class="cards" {@attach scene("cards")}>
  {#each cards as card (card)}
    <border {@attach measured(`cards/${card}`)}></border>
  {/each}
  <border class="double" {@attach measured("cards/last")}></border>
</grid>
<grid class="fitted" class:narrow={isGrown} {@attach scene("fitted")}>
  <border class="banner" {@attach measured("fitted/banner")}></border>
  {#each ["one", "two", "three"] as card (card)}
    <border {@attach measured(`fitted/${card}`)}></border>
  {/each}
</grid>
<grid class="spaced" {@attach scene("spaced")}>
  <border {@attach measured("spaced/first")}></border>
  <border class="last" {@attach measured("spaced/last")}></border>
</grid>
<grid class="bar" {@attach scene("bar")}>
  <border class="chip" {@attach measured("bar/first")}></border>
  <border class="chip" {@attach measured("bar/second")}></border>
</grid>
<grid class="split" {@attach scene("split")}>
  <border class="chip" {@attach measured("split/first")}></border>
  <border class="chip end" {@attach measured("split/second")}></border>
</grid>

<style>
  .page,
  .cards,
  .flow,
  .spaced,
  .bar,
  .split {
    justify-self: start;
    width: 200px;
  }

  .page {
    grid-template: "head head" 20px "side main" 1fr / 50px 1fr;
    height: 60px;
  }

  .head {
    grid-area: head;
  }

  .side {
    grid-area: side;
  }

  .main {
    grid-area: main;
  }

  .flow {
    grid-template-columns: repeat(2, 1fr);
    grid-auto-rows: 15px;
    grid-auto-flow: row;
  }

  .cards {
    grid-template-columns: [side] 1fr [main] 1fr;
    grid-auto-rows: 10px 20px;
    grid-auto-flow: row;
  }

  .fitted {
    grid-template-columns: repeat(auto-fill, minmax(60px, 1fr));
    grid-auto-rows: 10px;
    justify-self: start;
    width: 200px;
    column-gap: 10px;
  }

  .narrow {
    width: 130px;
  }

  .banner {
    grid-column: 1 / -1;
  }

  .double {
    grid-column: span 2;
  }

  .spaced {
    grid-template-rows: 10px;
    grid-template-columns: 30px 30px;
    align-content: center;
    justify-content: space-between;
    height: 40px;
  }

  .last {
    grid-column: -2;
  }

  .bar {
    display: flex;
    flex-direction: row-reverse;
  }

  .split {
    display: flex;
  }

  .chip {
    width: 40px;
    height: 10px;
  }

  .end {
    margin-inline-start: auto;
  }
</style>
