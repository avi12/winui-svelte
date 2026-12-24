<script lang="ts" module>
  import note from "./note.txt" with { type: "text" };

  const log: string[] = [];

  function open(name: string) {
    log.push(`open ${name}`);
    return {
      name,
      [Symbol.dispose]() {
        log.push(`close ${name}`);
      }
    };
  }

  using table = open("module");
  const WORDS = `${note} ${table.name}`;
</script>

<script lang="ts">
  import type { JavascriptReport } from "./report.ts";
  import type { TextBlock as TextBlockControl } from "#winui/microsoft/ui/xaml/controls/TextBlock";
  import { elementRef } from "winui-svelte";
  import { StackPanel, TextBlock } from "winui-svelte/components";

  const ROW_LENGTH = 2;
  const NUMBERS = [1, 2, 3];
  const TENTHS = [0.1, 0.2, 0.3];

  interface Props {
    report: (message: JavascriptReport) => void;
  }

  const { report }: Props = $props();
  const shown = elementRef<TextBlockControl>();
  const listed = elementRef<TextBlockControl>();
  let rows = $state("");

  function readRows() {
    using file = open("handler");
    rows = NUMBERS.values().chunks(ROW_LENGTH).map(row => row.join("+")).join(` ${file.name} `);
  }

  $effect(() => {
    if (rows === "") {
      readRows();
      return;
    }

    report({
      kind: "javascript",
      text: shown.current?.text,
      rows: listed.current?.text,
      sum: Math.sumPrecise(TENTHS),
      log
    });
  });
</script>

<StackPanel>
  <TextBlock {@attach shown.attach} text={WORDS} />
  <TextBlock {@attach listed.attach} text={rows} />
</StackPanel>
