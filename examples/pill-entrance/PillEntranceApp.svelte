<script lang="ts">
  import type { ExampleCommand, ExampleHost } from "#examples/harness/contract.ts";
  import { clipToRoundedRectangle } from "#src/window/native.js";
  import { flush } from "winui-svelte";
  import { Border, Window } from "winui-svelte/components";
  import type { WindowHandle } from "winui-svelte/components";
  import { Backdrop, exitApplication } from "winui-svelte/window";
  import { fade, fly } from "svelte/transition";

  const PILL_WIDTH = 300;
  const PILL_HEIGHT = 60;
  const MARKER_HEIGHT = 16;
  const RISE = 24;
  const RISE_MILLISECONDS = 400;
  const SETTLED_RADIUS = 12;
  const BUSY_AFTER_MILLISECONDS = 60;
  const FADE_MILLISECONDS = 200;
  const RISE_EASING = "cubic-bezier(0.2, 0, 0, 1)";
  const RISE_FROM_SCALE = 0.96;

  // How the pill comes in: Svelte's fly, Svelte's fade, or element.animate().
  // The transitions are global: they sit in a block inside the one the show
  // creates, where a local transition would not play
  const Entrance = {
    FLY: "fly",
    FADE: "fade",
    ANIMATE: "animate"
  } as const;
  type Entrance = typeof Entrance[keyof typeof Entrance];

  const { host }: { host: ExampleHost } = $props();

  let handle: WindowHandle | undefined = $state();
  let isShown = $state(false);
  let introEndedAt: number | null = null;
  let shownAt = 0;
  let spacer = $state(0);
  let entrance = $state<Entrance>(Entrance.FLY);

  function numberOf(value: unknown) {
    return typeof value === "number" ? value : 0;
  }

  // The whole window during the entrance, a rounded one after it, as the app's
  // own clip does; again whenever the window is resized, since it is in pixels
  function clip(radius: number) {
    const appWindow = handle?.appWindow;
    const isOpen = appWindow !== undefined;
    if (!isOpen) {
      return;
    }

    clipToRoundedRectangle({
      hwnd: appWindow.id.value,
      width: appWindow.size.width,
      height: appWindow.size.height,
      radius
    });
  }

  // The hidden window's bottom-right corner goes to x, y
  function place(command: ExampleCommand) {
    const appWindow = handle?.appWindow;
    const isOpen = appWindow !== undefined;
    if (!isOpen) {
      return;
    }

    appWindow.move({
      x: numberOf(command["x"]) - appWindow.size.width,
      y: numberOf(command["y"]) - appWindow.size.height
    });
  }

  function settle() {
    introEndedAt = performance.now();
    clip(SETTLED_RADIUS);
  }

  // The rise as an app writes it with the Web Animations API
  function rise(node: Element) {
    const animation = node.animate([{
      opacity: 0,
      translate: `0px ${RISE}px`,
      scale: String(RISE_FROM_SCALE)
    }, {
      opacity: 1,
      translate: "0px 0px",
      scale: "1"
    }], {
      duration: RISE_MILLISECONDS,
      easing: RISE_EASING,
      fill: "forwards"
    });
    animation.onfinish = settle;
  }

  // `entrance` picks how the pill comes in; `grow` grows the content above the pill by that much `growAfter`
  // milliseconds after the show; `busy` blocks the UI thread for that many milliseconds once the rise has
  // begun, as an app's own work at the show would
  function show(command: ExampleCommand) {
    entrance = Object.values(Entrance).find(kind => kind === command["entrance"]) ?? Entrance.FLY;
    introEndedAt = null;
    shownAt = performance.now();
    spacer = 0;
    isShown = true;
    flush();
    clip(0);
    const grownHeight = numberOf(command["grow"]);
    const isGrowing = grownHeight > 0;
    if (isGrowing) {
      setTimeout(() => {
        spacer = grownHeight;
        flush();
      }, numberOf(command["growAfter"]));
    }

    const busy = numberOf(command["busy"]);
    const isBusy = busy > 0;
    if (isBusy) {
      setTimeout(() => {
        const end = performance.now() + busy;
        while (performance.now() < end) {
          // The UI thread does nothing else meanwhile
        }
      }, BUSY_AFTER_MILLISECONDS);
    }
  }

  function hide() {
    isShown = false;
    flush();
  }

  function report(kind: string) {
    const appWindow = handle?.appWindow;
    host.report({
      kind,
      isVisible: appWindow?.isVisible ?? false,
      scale: handle?.scale ?? 1,
      shownAt,
      now: performance.now(),
      introEndedAt,
      bounds: appWindow === undefined ? null : {
        x: appWindow.position.x,
        y: appWindow.position.y,
        width: appWindow.size.width,
        height: appWindow.size.height
      }
    });
  }

  const commands = new Map<string, (command: ExampleCommand) => void>([
    ["place", place],
    ["show", show],
    ["hide", hide],
    ["info", () => undefined],
    ["close", exitApplication]
  ]);

  // svelte-ignore state_referenced_locally
  host.onCommand(command => {
    flush();
    commands.get(String(command["cmd"]))?.(command);
    const isClosing = command["cmd"] === "close";
    if (!isClosing) {
      report(String(command["cmd"]));
    }
  });
</script>

<!--
  The pill rises and fades in; the marker under it does not move, so every
  frame after the window first shows has it, unless the window shows nothing
-->
<Window
  activate={false}
  anchor="bottomRight"
  backdrop={Backdrop.transparent}
  dragRegions={isShown ? [{
    x: 0,
    y: 0,
    width: PILL_WIDTH,
    height: PILL_HEIGHT
  }] : undefined}
  isActivatable={false}
  isAlwaysOnTop
  isBorderless
  isHidden={!isShown}
  isResizable={false}
  isToolWindow
  onboundschanged={() => clip(introEndedAt === null ? 0 : SETTLED_RADIUS)}
  onclosed={exitApplication}
  passthroughRegions={isShown ? [{
    x: 0,
    y: PILL_HEIGHT,
    width: PILL_WIDTH,
    height: MARKER_HEIGHT
  }] : undefined}
  sizeToContent="both"
  title="Pill entrance"
  bind:handle
>
  {#if isShown}
    <stack-panel>
      <Border height={spacer} width={PILL_WIDTH} />
      {#if entrance === Entrance.ANIMATE}
        <border class="pill" {@attach rise}></border>
      {:else if entrance === Entrance.FADE}
        <border class="pill" onintroend={settle} in:fade|global={{ duration: FADE_MILLISECONDS }}></border>
      {:else}
        <border
          class="pill"
          onintroend={settle}
          in:fly|global={{
            y: RISE,
            duration: RISE_MILLISECONDS
          }}
        ></border>
      {/if}
      <Border background="#ff0000" height={MARKER_HEIGHT} width={PILL_WIDTH} />
    </stack-panel>
  {/if}
</Window>

<style>
  .pill {
    width: 300px;
    height: 60px;
    background: #ff00ff;
  }
</style>
