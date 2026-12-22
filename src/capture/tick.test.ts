import { startTick } from "./tick.ts";
import assert from "node:assert/strict";
import { mock, test } from "node:test";

// The drift-corrected tick over mocked timers: a millisecond at a time, as
// libuv runs them, the count over a second stays at the rate.

const SECOND = 1000;
const LATENESS = 55;
const STEP = 1;

function run({ framesPerSecond, milliseconds, lateness = 0 }: {
  framesPerSecond: number;
  milliseconds: number;
  lateness?: number;
}) {
  mock.timers.enable({
    apis: ["setTimeout", "Date"],
    now: 0
  });
  try {
    const times: number[] = [];
    let delay = 0;
    const tick = startTick({
      framesPerSecond,
      now: () => Date.now() + delay,
      onTick() {
        times.push(Date.now() + delay);
        const isFirst = times.length === 1;
        if (isFirst) {
          delay += lateness;
        }
      }
    });
    for (let elapsed = 0; elapsed < milliseconds; elapsed += STEP) {
      mock.timers.tick(STEP);
    }

    tick.stop();
    return times;
  } finally {
    mock.timers.reset();
  }
}

test("a rate that is not a whole number of milliseconds keeps its count over a second", () => {
  for (const framesPerSecond of [60, 120, 144]) {
    const times = run({
      framesPerSecond,
      milliseconds: SECOND + STEP
    });
    assert.equal(times.length, framesPerSecond);
  }
});

test("a call that ran long skips the ticks it missed instead of running them back to back", () => {
  const period = SECOND / 100;
  const times = run({
    framesPerSecond: 100,
    milliseconds: SECOND,
    lateness: LATENESS
  });
  const afterStall = times.slice(1);
  const offGrid = afterStall.filter(time => time % period !== 0);
  assert.deepEqual(offGrid, [], "every later tick lands on a deadline counted from the start");
  const gaps = afterStall.slice(1).map((time, i) => time - (afterStall[i] ?? 0));
  assert.ok(Math.min(...gaps) > STEP, "no two ticks run back to back");
  assert.ok((afterStall[0] ?? 0) >= LATENESS + period, "the deadlines the late call covered are skipped");
});

test("a rate below one a second counts as one", () => {
  const times = run({
    framesPerSecond: 0,
    milliseconds: SECOND * 3 + STEP
  });
  assert.equal(times.length, 3);
});
