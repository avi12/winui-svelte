/** Where each line of a text starts, for keeping one gutter icon per line. */
function lineOf({ text, offset }: { text: string; offset: number }) {
  return text.slice(0, offset).split("\n").length;
}

/**
 * The first of the marks on each line, with how many more share it: the gutter shows one icon a line, as WebStorm does
 * for its own colors, and the tooltip says "+n".
 */
export function firstPerLine<T extends { offset: number }>({ text, marks }: { text: string; marks: readonly T[] }) {
  const byLine = new Map<number, {
     mark: T;
     more: number 
  }>();
  for (const mark of marks) {
    const line = lineOf({
      text,
      offset: mark.offset
    });
    const seen = byLine.get(line);
    if (seen === undefined) {
      byLine.set(line, {
        mark,
        more: 0
      });
      continue;
    }

    seen.more += 1;
  }

  return [...byLine.values()];
}
