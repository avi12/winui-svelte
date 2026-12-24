<script lang="ts">
  import { accentsOf, partOf, readingOf } from "./readings.ts";
  import type { TextElement } from "#winui/microsoft/ui/xaml/documents/TextElement";
  import type { ExampleHost } from "#examples/harness/contract.ts";
  import type { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";
  import { control } from "winui-svelte";
  import {
    Border,
    CheckBox,
    Paragraph,
    ProgressBar,
    RichTextBlock,
    Run,
    Slider,
    StackPanel,
    TextBlock,
    ToggleSwitch,
    Window
  } from "winui-svelte/components";
  import { exitApplication } from "winui-svelte/window";

  const WINDOW_HEIGHT = 900;
  const WINDOW_WIDTH = 520;
  const HALF = 50;
  const LONG_WORD = "Donaudampfschifffahrt";
  const TWO_LINES = "a    b\nc";
  const { host }: { host: ExampleHost } = $props();
  const controls: Record<string, FrameworkElement> = {};
  const parts: Record<string, TextElement> = {};
  let isLoud = $state(true);

  function reading(name: string) {
    return control<FrameworkElement>(native => {
      controls[name] = native;
    });
  }

  function part(name: string) {
    return control<TextElement>(native => {
      parts[name] = native;
    });
  }

  // svelte-ignore state_referenced_locally
  host.onCommand(command => {
    const isStats = command["cmd"] === "stats";
    if (isStats) {
      host.report({
        kind: "stats",
        ...Object.fromEntries(Object.entries(controls).map(([name, native]) => [name, readingOf(native)])),
        accents: accentsOf(controls),
        parts: Object.fromEntries(Object.entries(parts).map(([name, native]) => [name, partOf(native)])),
        scale: controls["plain"]?.xamlRoot?.rasterizationScale ?? 1
      });
    }

    const isQuiet = command["cmd"] === "quiet";
    if (isQuiet) {
      isLoud = false;
    }

    const isClose = command["cmd"] === "close";
    if (isClose) {
      exitApplication();
    }
  });
</script>

<Window
  activate={false}
  height={WINDOW_HEIGHT}
  onclosed={exitApplication}
  placement={{
    x: -8000,
    y: 0
  }}
  title="Text CSS example"
  width={WINDOW_WIDTH}
>
  <StackPanel class="page">
    <Border class="stage"><TextBlock class="shadowed" text="&#x2588;" /></Border>
    <TextBlock class="line" {@attach reading("plain")} text="Hgx" />
    <TextBlock class="line tall" {@attach reading("tall")} text="Hgx" />
    <TextBlock class="line spaced" {@attach reading("spaced")} text="Hgx" />
    <TextBlock class="line trimmed" {@attach reading("trimmed")} text="Hgx" />
    <TextBlock class="line both-lines" {@attach reading("bothLines")} text="Hgx" />
    <TextBlock class="line kept" {@attach reading("kept")} text={TWO_LINES} />
    <TextBlock class="narrow whole-words" {@attach reading("wholeWords")} text={LONG_WORD} />
    <TextBlock class="narrow within-words" {@attach reading("withinWords")} text={LONG_WORD} />
    <TextBlock class="line settings" {@attach reading("settings")} text="Hgx" />
    <text-block class="wide" {@attach reading("wide")}>ab 1</text-block>
    <TextBlock class="menu" {@attach reading("menu")} text="Hgx" />
    <TextBlock class="keyword" {@attach reading("keyword")} text="Hgx" />
    <RichTextBlock class="rich" {@attach reading("rich")}><Paragraph><Run text="Paragraph" /></Paragraph></RichTextBlock>
    <RichTextBlock class="rich indented" {@attach reading("indented")}><Paragraph><Run text="Paragraph" /></Paragraph></RichTextBlock>
    <TextBlock class="line">
      <Run class="word" class:loud={isLoud} {@attach part("word")} text="Word" />
      <Run class="word" {@attach part("chosen")} fontSize={12} text="Chosen" />
      <Run {@attach part("plain")} text="Plain" />
    </TextBlock>
    <StackPanel class="accented">
      <CheckBox {@attach reading("check")} content="Checked" isChecked />
      <ToggleSwitch {@attach reading("toggle")} isOn />
      <Slider {@attach reading("slider")} value={HALF} />
      <ProgressBar {@attach reading("progress")} value={HALF} />
    </StackPanel>
  </StackPanel>
</Window>

<style>
  .page {
    background-color: #e0f0ff;
  }

  .stage {
    justify-self: start;
    width: 300px;
    height: 80px;
  }

  .shadowed {
    align-self: start;
    justify-self: start;
    color: #000000;
    font-size: 40px;
    text-shadow: 120px 0 0 #ff0000;
  }

  .line {
    justify-self: start;
    color: #000000;
    font-size: 24px;
  }

  .tall {
    line-height: 2;
  }

  .spaced {
    letter-spacing: 3px;
  }

  .trimmed {
    text-box: trim-both cap alphabetic;
  }

  .both-lines {
    text-decoration: underline line-through solid currentColor;
  }

  .kept {
    white-space: pre;
  }

  .narrow {
    width: 80px;
    font-size: medium;
    text-wrap: wrap;
  }

  .whole-words {
    overflow-wrap: normal;
  }

  .within-words {
    overflow-wrap: anywhere;
  }

  .settings {
    forced-color-adjust: none;
    font-variant-emoji: text;
    unicode-bidi: plaintext;
    direction: rtl;
    text-size-adjust: none;
  }

  .wide {
    text-transform: uppercase full-width;
  }

  .menu {
    font: menu;
  }

  .keyword {
    font: italic 600 condensed xx-large / 1.5 Bahnschrift;
  }

  .word {
    color: #c42b1c;
    font-weight: 700;
    font-size: 30px;
  }

  .loud {
    font-style: italic;
    font-size: 40px;
  }

  .rich {
    justify-self: start;
    font-size: 20px;
  }

  .indented {
    text-indent: 40px;
  }

  .accented {
    accent-color: #c42b1c;
  }
</style>
