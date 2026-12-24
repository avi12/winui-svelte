<script lang="ts">
  import type { ExampleHost } from "#examples/harness/contract.ts";
  import { sineWav } from "#examples/media-elements/samples.ts";
  import { projectAs } from "#winui/lifetime";
  import type { MediaPlayerElement as NativePlayer } from "#winui/microsoft/ui/xaml/controls/MediaPlayerElement";
  import type { TextBox as NativeTextBox } from "#winui/microsoft/ui/xaml/controls/TextBox";
  import type { UIElement } from "#winui/microsoft/ui/xaml/UIElement";
  import { SolidColorBrush } from "#winui/microsoft/ui/xaml/media/SolidColorBrush";
  import { onDestroy } from "svelte";
  import { SvelteMap } from "svelte/reactivity";
  import { control, elementRef } from "winui-svelte";
  import {
    Border,
    Button,
    CheckBox,
    Expander,
    ListView,
    MediaPlayerElement,
    NumberBox,
    StackPanel,
    TextBlock,
    TextBox,
    Window
  } from "winui-svelte/components";
  import { Form, textField } from "winui-svelte/forms";
  import type { FormHandle } from "winui-svelte/forms";
  import { createMediaPlayer, mediaSourceOfBytes } from "winui-svelte/media";
  import { exitApplication } from "winui-svelte/window";

  const WINDOW_HEIGHT = 760;
  const WINDOW_WIDTH = 520;
  const HUNDRED = 100;
  const TOP = 10;
  const BEYOND = 12;
  const INSIDE = 5;
  // Microsoft.UI.Xaml.FocusState.Programmatic
  const PROGRAMMATIC = 3;
  const HEXADECIMAL = 16;
  const TONE_MILLISECONDS = 20_000;
  const ROWS = ["one", "two"];
  const { host }: { host: ExampleHost } = $props();
  const probes = new SvelteMap<string, UIElement>();
  const field = elementRef<NativeTextBox>();
  const player = createMediaPlayer({});
  const flags = $state({
    isBusy: false,
    isChecked: false,
    isOpen: false,
    isReadOnly: false,
    isBadged: false,
    isSelected: false,
    isRightToLeft: false,
    isMuted: false,
    isRowChecked: false,
    isListOff: false
  });
  let lines = $state(["a", "b"]);
  let text = $state("");
  let answer = $state("");
  let amount = $state(INSIDE);
  let handle = $state<FormHandle>();

  onDestroy(() => player.dispose());

  function probe(name: string) {
    return control<UIElement>(native => {
      probes.set(name, native);
      return () => probes.delete(name);
    });
  }

  function hex(brush: unknown) {
    const { color } = projectAs(brush, SolidColorBrush);
    return [color.r, color.g, color.b].map(channel => channel.toString(HEXADECIMAL).padStart(2, "0")).join("");
  }

  // The player is muted before, so nothing is heard
  async function play() {
    const tone = sineWav(TONE_MILLISECONDS);
    player.player.source = await mediaSourceOfBytes({
      bytes: tone,
      contentType: "audio/wav"
    });
    player.player.play();
  }

  const changes = new Map<string, () => unknown>([
    ["busy", () => (flags.isBusy = true)],
    ["check", () => (flags.isChecked = true)],
    ["open", () => (flags.isOpen = true)],
    ["readOnly", () => (flags.isReadOnly = true)],
    ["type", () => (text = "typed")],
    ["badge", () => (flags.isBadged = true)],
    ["unbadge", () => (flags.isBadged = false)],
    ["select", () => (flags.isSelected = true)],
    ["rightToLeft", () => (flags.isRightToLeft = true)],
    ["mute", () => (player.player.isMuted = true)],
    ["rowCheck", () => (flags.isRowChecked = true)],
    ["listOff", () => (flags.isListOff = true)],
    ["report", () => handle?.reportValidity()],
    ["answer", () => (answer = "filled")],
    ["beyond", () => (amount = BEYOND)],
    ["add", () => (lines = [...lines, "c"])],
    ["focus", () => field.current?.focus(PROGRAMMATIC)],
    ["play", play]
  ]);

  // svelte-ignore state_referenced_locally
  host.onCommand(command => {
    const name = String(command["cmd"]);
    const isStats = name === "stats";
    if (isStats) {
      const box = field.current;
      host.report({
        kind: "stats",
        ...Object.fromEntries([...probes].map(([probed, native]) => [probed, Math.round(native.opacity * HUNDRED)])),
        placeholder: box === undefined ? "" : hex(box.placeholderForeground),
        selection: box === undefined ? "" : hex(box.selectionHighlightColor)
      });
    }

    changes.get(name)?.();

    const isClose = name === "close";
    if (isClose) {
      exitApplication();
    }
  });
</script>

{#snippet rowOf(row: string)}
  <StackPanel class="row">
    <CheckBox class="pick" isChecked={flags.isRowChecked && row === "one"} />
    <TextBlock class="cell" {@attach probe(`cell-${row}`)} text={row} />
  </StackPanel>
{/snippet}

<Window
  activate={false}
  height={WINDOW_HEIGHT}
  onclosed={exitApplication}
  placement={{
    x: -8000,
    y: 0
  }}
  title="Selectors example"
  width={WINDOW_WIDTH}
>
  <StackPanel class="page">
    <Button class="save" isEnabled={!flags.isBusy}>
      <TextBlock class="label" {@attach probe("label")} text="Save" />
    </Button>
    <StackPanel class="options">
      <CheckBox class="option" bind:isChecked={flags.isChecked} />
      <TextBlock class="next" {@attach probe("next")} text="next" />
      <TextBlock class="later" {@attach probe("later")} text="later" />
    </StackPanel>
    <Expander class="more" {@attach probe("more")} bind:isExpanded={flags.isOpen}>
      <TextBlock class="inside" {@attach probe("inside")} text="inside" />
    </Expander>
    <TextBox
      class="field"
      {@attach probe("field")}
      {@attach field.attach}
      isReadOnly={flags.isReadOnly}
      placeholderText="Name"
      bind:text
    />
    <Border class={["card", flags.isSelected && "selected"]} {@attach probe("card")}>
      <StackPanel>
        <TextBlock class="title" {@attach probe("title")} text="title" />
        {#if flags.isBadged}
          <TextBlock class="badge" text="new" />
        {/if}
      </StackPanel>
    </Border>
    <StackPanel flowDirection={flags.isRightToLeft ? "RightToLeft" : "LeftToRight"}>
      <TextBlock class="word" {@attach probe("word")} text="word" />
    </StackPanel>
    <StackPanel language="de-CH">
      <TextBlock class="swiss" {@attach probe("swiss")} text="Grüezi" />
    </StackPanel>
    <NumberBox
      class="amount"
      {@attach probe("amount")}
      maximum={TOP}
      minimum={0}
      validationMode="Disabled"
      value={amount}
    />
    <Form class="form" {@attach probe("form")} bind:handle>
      <TextBox
        class="answer"
        {@attach textField({
          name: "answer",
          required: true
        })}
        {@attach probe("answer")}
        bind:text={answer}
      />
    </Form>
    <MediaPlayerElement class="player" {@attach probe("player")} {@attach control<NativePlayer>(native => player.attachTo(native))} />
    <ListView class="rows" {@attach probe("rows")} isEnabled={!flags.isListOff} item={rowOf} items={ROWS} key={row => row} />
    <CheckBox {@attach probe("plain")} />
    <StackPanel class="lines">
      {#each lines as line (line)}
        <TextBlock class="line" {@attach probe(`line-${line}`)} text={line} />
      {/each}
    </StackPanel>
  </StackPanel>
</Window>

<style>
  check-box {
    opacity: 0.91;
  }

  .save:disabled .label {
    opacity: 0.11;
  }

  .option:checked {
    & + .next {
      opacity: 0.21;
    }

    & ~ .later {
      opacity: 0.22;
    }
  }

  .more:open {
    opacity: 0.31;

    .inside {
      opacity: 0.32;
    }
  }

  .field {
    &:placeholder-shown {
      opacity: 0.41;
    }

    &:read-only {
      opacity: 0.42;
    }

    &::placeholder {
      color: #123456;
    }

    &::selection {
      background-color: #654321;
    }
  }

  .card {
    &:has(.badge) {
      opacity: 0.51;
    }

    &.selected .title {
      opacity: 0.52;
    }
  }

  .word:dir(rtl) {
    opacity: 0.61;
  }

  .swiss:lang(de) {
    opacity: 0.62;
  }

  .amount:in-range {
    opacity: 0.71;
  }

  .amount:out-of-range {
    opacity: 0.72;
  }

  .form:invalid {
    opacity: 0.81;
  }

  .answer {
    &:required:invalid {
      opacity: 0.82;
    }

    &:user-invalid:invalid {
      opacity: 0.83;
    }

    &:required:valid {
      opacity: 0.84;
    }
  }

  .player:paused {
    opacity: 0.85;
  }

  .player:muted {
    opacity: 0.86;
  }

  .pick:checked + .cell {
    opacity: 0.93;
  }

  .rows:disabled .cell {
    opacity: 0.94;
  }

  .rows:has(.pick:checked) {
    opacity: 0.95;
  }

  .page:focus-within .label {
    opacity: 0.12;
  }

  .player:playing {
    opacity: 0.87;
  }

  .line {
    &:nth-child(odd) {
      opacity: 0.24;
    }

    & + & {
      opacity: 0.25;
    }

    &:nth-child(3):last-child {
      opacity: 0.26;
    }
  }
</style>
