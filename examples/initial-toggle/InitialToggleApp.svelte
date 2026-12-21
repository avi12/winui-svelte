<script lang="ts">
  import type { ExampleCommand, ExampleHost } from "#examples/harness/contract.ts";
  import { FrameworkElement, projectAs, VisualTreeHelper } from "#src/components/generated/bindings.js";
  import type { ToggleSwitch as ToggleSwitchControl } from "#winui/microsoft/ui/xaml/controls/ToggleSwitch";
  import { CompositionTarget } from "#winui/microsoft/ui/xaml/media/CompositionTarget";
  import { onMount } from "svelte";
  import { control, flush } from "winui-svelte";
  import { StackPanel, ToggleSwitch, Window } from "winui-svelte/components";
  import { exitApplication } from "winui-svelte/window";

  const WINDOW_HEIGHT = 300;
  const WINDOW_WIDTH = 300;
  // The frames read after the switch first lays out: longer than the
  // template's Off to On transition
  const FRAMES_READ = 12;
  // The part of ToggleSwitch's template that holds the "on" colours: its
  // opacity goes from 0 (off) to 1 (on)
  const ON_COLOURS_PART = "SwitchKnobBounds";

  interface Props {
    host: ExampleHost;
  }

  type SwitchName = "mounted" | "shown";

  interface Seen {
    // At the app's own attachment, which runs after the component linked it
    isOnAtAttach: boolean;
    // The opacity of the "on" colours on each frame from the first layout
    onOpacities: number[];
  }

  const props: Props = $props();
  let isShown = $state(false);
  const seen: Partial<Record<SwitchName, Seen>> = {};

  function onOpacity(toggle: ToggleSwitchControl) {
    const hasTemplate = VisualTreeHelper.getChildrenCount(toggle) > 0;
    if (!hasTemplate) {
      return -1;
    }

    const root = projectAs(VisualTreeHelper.getChild(toggle, 0), FrameworkElement);
    const part = projectAs(root.findName(ON_COLOURS_PART), FrameworkElement);
    return part.opacity;
  }

  function watch(name: SwitchName) {
    return control<ToggleSwitchControl>(toggle => {
      const record: Seen = {
        isOnAtAttach: toggle.isOn,
        onOpacities: []
      };
      seen[name] = record;
      const stopLoaded = toggle.onLoaded(() => {
        record.onOpacities.push(onOpacity(toggle));
        const token = CompositionTarget.add_Rendering(() => {
          record.onOpacities.push(onOpacity(toggle));
          const isDone = record.onOpacities.length >= FRAMES_READ;
          if (isDone) {
            CompositionTarget.remove_Rendering(token);
          }
        });
      });
      return stopLoaded;
    });
  }

  const commands = new Map<string, (command: ExampleCommand) => void>([
    ["show", () => {
      isShown = true;
      flush();
      props.host.report({ kind: "shown" });
    }],
    ["stats", () => props.host.report({
      kind: "stats",
      seen
    })],
    ["close", () => exitApplication()]
  ]);

  onMount(() => props.host.onCommand(command => commands.get(String(command["cmd"]))?.(command)));
</script>

<Window height={WINDOW_HEIGHT} onclosed={exitApplication} title="Initial toggle example" width={WINDOW_WIDTH}>
  <StackPanel>
    <ToggleSwitch {@attach watch("mounted")} isOn={true} />
    {#if isShown}
      <StackPanel class="enter">
        <ToggleSwitch {@attach watch("shown")} bind:isOn={() => true, () => {}} />
      </StackPanel>
    {/if}
  </StackPanel>
</Window>

<style>
  @keyframes enter {
    from {
      opacity: 0;
      translate: 0 8px;
    }

    to {
      opacity: 1;
      translate: 0 0;
    }
  }

  .enter {
    animation: enter 280ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }
</style>
