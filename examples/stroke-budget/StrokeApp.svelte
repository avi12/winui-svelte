<script lang="ts">
  import { createDrawer, StrokeRenderer } from "./renderers.ts";
  import type { StrokeTargets } from "./renderers.ts";
  import { pointsDue, strokePoints, summaryOf } from "./stroke.ts";
  import type { StrokePoint } from "./stroke.ts";
  import type { ExampleCommand, ExampleHost } from "#examples/harness/contract.ts";
  import type { Polyline as NativePolyline } from "#winui/microsoft/ui/xaml/shapes/Polyline";
  import { flushSync } from "svelte";
  import { elementRef, flush } from "winui-svelte";
  import { Border, Path, Polyline, Window } from "winui-svelte/components";
  import type { WindowHandle } from "winui-svelte/components";
  import { enableInputEvents, setPointerCapture } from "winui-svelte/input";
  import type { CaptureControl, PointerEvent } from "winui-svelte/input";
  import { Canvas2D, createCanvas2D } from "winui-svelte/win2d/context-2d";
  import { Backdrop, exitApplication, startTimer } from "winui-svelte/window";

  const FRAME_MILLISECONDS = 16;
  const DROPPED_FRAME_MILLISECONDS = 20;
  // Moves under 1.5 DIP are dropped, as the overlay this budget is for drops them.
  const MINIMUM_MOVE = 1.5;
  const CANVAS_SIZE = 720;
  // A right press ends the stroke and clears it, as Escape would.
  const RIGHT_BUTTON = 2;

  interface Props {
    // The harness's, handed over once: it never changes.
    host: ExampleHost;
  }

  const { host }: Props = $props();

  enableInputEvents();

  const backdrop = Object.values(Backdrop).find(kind => kind === host.options["backdrop"]) ?? Backdrop.transparent;
  let handle: WindowHandle | undefined = $state();
  let isActivatable = $state(false);
  let renderer = $state<string>(StrokeRenderer.POLYLINE_SET);
  let isGlowing = $state(false);
  let points = $state.raw<readonly StrokePoint[]>([]);
  let pathData = $state("");
  // The canvas the Canvas 2D renderers draw on, kept across runs.
  const ownCanvas = createCanvas2D({
    width: CANVAS_SIZE,
    height: CANVAS_SIZE
  });
  let canvas = $state.raw(ownCanvas);
  const core = elementRef<NativePolyline>();
  const glow = elementRef<NativePolyline>();
  const surface = elementRef<CaptureControl>();
  const isPolyline = $derived(renderer === StrokeRenderer.POLYLINE_SET || renderer === StrokeRenderer.POLYLINE_APPEND);
  const isCanvas = $derived(renderer === StrokeRenderer.CANVAS || renderer === StrokeRenderer.CANVAS_ALL);

  const targets: StrokeTargets = {
    setPoints(next) {
      points = next;
    },
    setPathData(data) {
      pathData = data;
    },
    polylineCollections() {
      return [core.current, isGlowing ? glow.current : undefined].flatMap(polyline => (polyline === undefined ? [] : [polyline.points]));
    },
    context: () => canvas.getContext("2d")
  };

  function settle() {
    flushSync();
    flush();
  }

  function reset() {
    points = [];
    pathData = "";
    canvas.getContext("2d")?.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    settle();
  }

  // Replays a stroke of `points` points arriving one per `pointMs`, updating
  // the renderer once per frame from a 16 ms timer, and reports every frame.
  function run(command: ExampleCommand) {
    renderer = String(command["renderer"] ?? StrokeRenderer.POLYLINE_SET);
    isGlowing = command["glow"] === true;
    reset();
    const count = Number(command["points"] ?? 0);
    const pointMilliseconds = Number(command["pointMs"] ?? 1);
    const stroke = strokePoints(count);
    const drawer = createDrawer({
      renderer: Object.values(StrokeRenderer).find(kind => kind === renderer) ?? StrokeRenderer.POLYLINE_SET,
      targets,
      isGlowing
    });
    const frames: {
      updateMs: number;
      frameMs: number;
      callCount: number;
      added: number;
    }[] = [];
    const started = performance.now();
    let lastTick = started;
    let delivered = 0;
    const stop = startTimer({
      milliseconds: FRAME_MILLISECONDS,
      onTick() {
        const now = performance.now();
        const due = pointsDue({
          elapsed: now - started,
          pointMilliseconds,
          count
        });
        const added = stroke.slice(delivered, due);
        delivered = due;
        const before = performance.now();
        const callCount = drawer.update({
          added,
          all: stroke.slice(0, due)
        });
        settle();
        frames.push({
          updateMs: performance.now() - before,
          frameMs: now - lastTick,
          callCount,
          added: added.length
        });
        lastTick = now;
        const isDone = delivered >= count;
        if (isDone) {
          stop();
          finish();
        }
      }
    });

    function finish() {
      const updates = frames.map(frame => frame.updateMs);
      const intervals = frames.map(frame => frame.frameMs).slice(1);
      host.report({
        kind: "run",
        renderer,
        isGlowing,
        points: count,
        pointMs: pointMilliseconds,
        scale: handle?.scale ?? 1,
        frames,
        updateMs: summaryOf(updates),
        frameMs: summaryOf(intervals),
        droppedFrames: intervals.filter(interval => interval > DROPPED_FRAME_MILLISECONDS).length,
        callCount: summaryOf(frames.map(frame => frame.callCount))
      });
    }
  }

  // A real stroke: press, move, release; every coalesced point is kept and
  // drawn once per frame by the same renderer.
  let pending: StrokePoint[] = [];
  let drawn: StrokePoint[] = [];
  let liveDrawer = createDrawer({
    renderer: StrokeRenderer.POLYLINE_SET,
    targets,
    isGlowing: false
  });
  let stopLive: (() => void) | undefined;

  function keep(point: StrokePoint) {
    const last = pending.at(-1) ?? drawn.at(-1);
    const isFar = last === undefined || Math.hypot(point.x - last.x, point.y - last.y) >= MINIMUM_MOVE;
    if (isFar) {
      pending.push(point);
    }
  }

  const commands = new Map<string, (command: ExampleCommand) => void>([
    ["run", run],
    ["cover", () => {
      handle?.cover();
      host.report({
        kind: "cover",
        scale: handle?.scale ?? 1
      });
    }],
    ["activatable", command => {
      isActivatable = command["isActivatable"] === true;
      host.report({ kind: "activatable" });
    }],
    ["close", () => exitApplication()]
  ]);
  // svelte-ignore state_referenced_locally
  host.onCommand(command => commands.get(String(command["cmd"]))?.(command));
</script>

<Window
  {backdrop}
  {isActivatable}
  isAlwaysOnTop
  isBorderless
  isResizable={false}
  isToolWindow
  onclosed={exitApplication}
  title="Stroke budget"
  bind:handle
>
  <grid
    {@attach surface.attach}
    onpointercancel={() => {
      stopLive?.();
      stopLive = undefined;
    }}
    onpointerdown={(event: PointerEvent) => {
      stopLive?.();
      stopLive = undefined;
      reset();
      const isRightButton = event.button === RIGHT_BUTTON;
      if (isRightButton) {
        return;
      }

      pending = [];
      drawn = [];
      liveDrawer = createDrawer({
        renderer: Object.values(StrokeRenderer).find(kind => kind === renderer) ?? StrokeRenderer.POLYLINE_SET,
        targets,
        isGlowing
      });
      const control = surface.current;
      if (control !== undefined) {
        setPointerCapture({
          control,
          pointerId: event.pointerId
        });
      }

      keep({
        x: event.clientX,
        y: event.clientY
      });
      stopLive = startTimer({
        milliseconds: FRAME_MILLISECONDS,
        onTick() {
          drawn = [...drawn, ...pending];
          liveDrawer.update({
            added: pending,
            all: drawn
          });
          pending = [];
          settle();
        }
      });
    }}
    onpointermove={(event: PointerEvent) => {
      for (const moved of event.getCoalescedEvents()) {
        keep({
          x: moved.clientX,
          y: moved.clientY
        });
      }
    }}
    onpointerup={() => {
      stopLive?.();
      stopLive = undefined;
    }}
    role="presentation"
  >
    <!-- Nearly clear, so the whole window takes the pointer. -->
    <Border background="#01000000" />
    {#if isPolyline}
      {#if isGlowing}
        <Polyline class="glow" {@attach glow.attach} points={points.map(({ x, y }) => [x, y])} />
      {/if}
      <Polyline class="core" {@attach core.attach} points={points.map(({ x, y }) => [x, y])} />
    {:else if isCanvas}
      <Canvas2D height={CANVAS_SIZE} width={CANVAS_SIZE} bind:canvas />
    {:else}
      {#if isGlowing}
        <Path class="glow" data={pathData} />
      {/if}
      <Path class="core" data={pathData} />
    {/if}
  </grid>
</Window>

<style>
  .core {
    stroke: #00e5ff;
    stroke-width: 3px;
  }

  .glow {
    stroke: #00e5ff;
    stroke-width: 9px;
    opacity: 0.6;
    filter: blur(12px);
  }
</style>
