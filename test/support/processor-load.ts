import { processorMilliseconds } from "#test/support/example-process.ts";

// The share of a core a process uses while it sits idle, over many short
// stretches, because a spin shows in some stretches only.

const STRETCH_MILLISECONDS = 5000;
const STRETCHES = 6;
const PERCENT = 100;

export function pause(milliseconds: number) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

// The share of one core the process used over the next `milliseconds`.
async function percentOfCoreOver({ pid, milliseconds }: {
  pid: number;
  milliseconds: number;
}) {
  const before = processorMilliseconds(pid);
  const started = performance.now();
  await pause(milliseconds);
  return (processorMilliseconds(pid) - before) / (performance.now() - started) * PERCENT;
}

export function medianOf(values: number[]) {
  const sorted = values.toSorted((first, second) => first - second);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

// The percent of one core the process used in each of the next stretches.
export async function stretchesOf(pid: number) {
  const percents: number[] = [];
  for (let iStretch = 0; iStretch < STRETCHES; iStretch += 1) {
    percents.push(
      await percentOfCoreOver({
        pid,
        milliseconds: STRETCH_MILLISECONDS
      })
    );
  }

  return percents;
}
