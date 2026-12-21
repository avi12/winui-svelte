<script lang="ts">
  import { Window } from "winui-svelte/components";
  import type { WindowHandle } from "winui-svelte/components";

  let { handle = $bindable(), onrisen }: {
    handle?: WindowHandle | undefined;
    onrisen: (isFinished: boolean) => void;
  } = $props();

  // A rise long enough that a window whose first frame is never reported
  // fails the wait below, short enough to keep the test quick
  const RISE_MILLISECONDS = 100;
  const WAIT_MILLISECONDS = 3000;

  // Hidden for the first moment and made visible within the same update, as
  // a pill whose show waits on state its own effect sets
  let isWaiting = $state(true);
  $effect(() => {
    if (handle !== undefined) {
      isWaiting = false;
    }
  });

  // A moment after the window opened, as a pill's show plays on a later
  // keypress: by then the window, not the content's creation, decides when
  // an animation starts
  const START_DELAY_MILLISECONDS = 500;

  function rise(node: Element) {
    let timer = setTimeout(() => {
      const animation = node.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: RISE_MILLISECONDS,
        fill: "forwards"
      });
      timer = setTimeout(() => onrisen(false), WAIT_MILLISECONDS);
      animation.finished.then(() => {
        clearTimeout(timer);
        onrisen(true);
      }, () => undefined);
    }, START_DELAY_MILLISECONDS);
    return () => clearTimeout(timer);
  }
</script>

<Window activate={false} isHidden={isWaiting} title="Swap" bind:handle>
  <grid {@attach rise}></grid>
</Window>
