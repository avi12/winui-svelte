<script lang="ts">
  import { threadDesktopName } from "./native.ts";
  import { createForegroundSource } from "#src/window/events/foreground-native.js";
  import type { ExampleCommand, ExampleHost } from "#examples/harness/contract.ts";
  import { StackPanel, TextBlock, Window } from "winui-svelte/components";
  import type { WindowHandle } from "winui-svelte/components";
  import { exitApplication } from "winui-svelte/window";
  import { bringWindowToFront, ForegroundTracking, trackForeground } from "winui-svelte/window/foreground";

  const WINDOW_HEIGHT = 160;
  const WINDOW_WIDTH = 420;
  const PERSON_DESKTOP = "Default";

  interface Props {
    // The harness's, handed over once: it never changes.
    host: ExampleHost;
  }

  const { host }: Props = $props();

  let handle: WindowHandle | undefined = $state();
  let changes = $state(0);
  let tracking = $state("none");
  let tracker: ReturnType<typeof trackForeground> | null = null;

  // `{ cmd: "track", tracking: "events" | "polling" | "none" }`: how the window follows the foreground.
  function track(command: ExampleCommand) {
    tracker?.stop();
    tracking = String(command["tracking"] ?? "none");
    const isTracking = tracking !== "none";
    tracker = isTracking
      ? trackForeground({
        tracking: tracking === ForegroundTracking.events ? ForegroundTracking.events : ForegroundTracking.polling,
        onChanged() {
          changes += 1;
        }
      })
      : null;
    report({ kind: "track" });
  }

  const desktop = threadDesktopName();
  const source = createForegroundSource();

  // `{ cmd: "facts", hwnd }`: the class and the process of a window, read through the foreground bindings.
  function facts(command: ExampleCommand) {
    const hwnd = BigInt(String(command["hwnd"] ?? handle?.appWindow.id.value ?? 0n));
    report({
      kind: "facts",
      extra: {
        windowClass: source.classOf(hwnd),
        windowProcess: source.processOf(hwnd),
        isWindow: source.isWindow(hwnd)
      }
    });
  }

  function report({ kind, extra = {} }: {
    kind: string;
    extra?: object;
  }) {
    tracker?.check();
    host.report({
      kind,
      hwnd: String(handle?.appWindow.id.value ?? 0n),
      current: String(tracker?.current ?? 0n),
      lastRealApp: String(tracker?.lastRealApp ?? 0n),
      changes,
      desktop,
      ...extra
    });
  }

  function front() {
    const hwnd = handle?.appWindow.id.value;
    const isOwnDesktop = desktop !== PERSON_DESKTOP;
    const canBring = hwnd !== undefined && isOwnDesktop;
    report({
      kind: "front",
      extra: {
        isInFront: canBring ? bringWindowToFront(hwnd) : false
      }
    });
  }

  const commands = new Map<string, (command: ExampleCommand) => void>([
    ["track", track],
    ["front", front],
    ["facts", facts],
    ["state", () => report({ kind: "state" })],
    ["close", () => exitApplication()]
  ]);
  // svelte-ignore state_referenced_locally
  host.onCommand(command => commands.get(String(command["cmd"]))?.(command));
</script>

<Window
  height={WINDOW_HEIGHT}
  onclosed={() => {
    tracker?.stop();
    exitApplication();
  }}
  title="Foreground example"
  width={WINDOW_WIDTH}
  bind:handle
>
  <StackPanel>
    <TextBlock>Following the foreground: {tracking}</TextBlock>
    <TextBlock>{changes} changes</TextBlock>
  </StackPanel>
</Window>
