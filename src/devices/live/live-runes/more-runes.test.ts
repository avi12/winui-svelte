import "#src/state/test-support/svelte-runes.js";
import { deliver, Trigger } from "#src/devices/live/live-runes/test-support/fixtures.js";
import { FakeWatcher } from "#src/devices/test-support/fake-watcher.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const { gamepads } = await import("#src/devices/input/gamepads.svelte.js");
const { track } = await import("#src/state/test-support/track.svelte.js");
const { displays } = await import("#src/devices/display/displays.svelte.js");
const { lightSensor } = await import("#src/devices/power/sensors.svelte.js");
const { inputDevices } = await import("#src/devices/input/input-devices.svelte.js");
const { createWakeDetector } = await import("#src/devices/power/system-power.js");

const LUX = 320;

test("gamepads listed follow the added and removed events", () => {
  const trigger = new Trigger();
  let count = 0;
  const pads = gamepads({
    source: {
      list: () => Array.from({ length: count }, () => ({
        isWireless: false,
        read: () => ({
          timestamp: 0n,
          buttons: 0,
          leftTrigger: 0,
          rightTrigger: 0,
          leftThumbstickX: 0,
          leftThumbstickY: 0,
          rightThumbstickX: 0,
          rightThumbstickY: 0
        })
      })),
      subscriptions: [trigger.subscription]
    },
    deliver
  });
  const seen = track(() => pads.gamepads.length);
  count = 2;
  trigger.fire();
  assert.deepEqual(seen.values, [0, 2]);
  seen.stop();
});

test("displays list the areas and mark the primary", () => {
  const area = {
    outerBounds: {
      x: 0,
      y: 0,
      width: 1920,
      height: 1080
    },
    workArea: {
      x: 0,
      y: 0,
      width: 1920,
      height: 1040
    },
    refreshRate: 60
  };
  const screens = displays({
    source: {
      list: () => [
        {
          ...area,
          id: 1n,
          isPrimary: true
        },
        {
          ...area,
          id: 2n,
          isPrimary: false
        }
      ],
      subscriptions: []
    },
    deliver
  });
  assert.equal(screens.count, 2);
  assert.equal(screens.primary?.id, 1n);
});

test("a sensor the machine lacks is unavailable and reads null", () => {
  const missing = lightSensor({
    sensor: null,
    deliver
  });
  assert.equal(missing.isAvailable, false);
  assert.equal(missing.reading, null);

  const trigger = new Trigger();
  let lux = LUX;
  const present = lightSensor({
    sensor: {
      getCurrentReading: () => ({ illuminanceInLux: lux }),
      onReadingChanged: trigger.subscription
    },
    deliver
  });
  const seen = track(() => present.reading?.lux);
  lux = 1;
  trigger.fire();
  assert.deepEqual(seen.values, [LUX, 1]);
  seen.stop();
});

test("the input capabilities are read again when an input device comes or goes", () => {
  const watcher = new FakeWatcher();
  let isMousePlugged = false;
  const input = inputDevices({
    source: {
      mouse: () => ({
        isPresent: isMousePlugged,
        buttons: isMousePlugged ? 5 : 0,
        hasVerticalWheel: isMousePlugged,
        hasHorizontalWheel: false,
        hasSwappedButtons: false
      }),
      hasKeyboard: () => true,
      touch: () => ({
        isPresent: false,
        contacts: 0
      }),
      pointerDevices: () => []
    },
    createSource: () => watcher,
    deliver
  });
  const seen = track(() => [input.hasMouse, input.canHover, input.hasWheel]);
  watcher.completeEnumeration();
  isMousePlugged = true;
  watcher.remove("anything");
  assert.deepEqual(seen.values.at(-1), [true, true, true]);
  assert.equal(input.hasKeyboard, true);
  seen.stop();
});

test("a tick that comes long after the last one is a wake from sleep", () => {
  let time = 0;
  const wakes = createWakeDetector({
    now: () => time,
    gapMilliseconds: 10_000
  });
  for (let tick = 0; tick < 5; tick += 1) {
    time += 1000;
    wakes.tick();
  }

  assert.equal(wakes.count, 0);
  time += 3_600_000;
  wakes.tick();
  time += 1000;
  wakes.tick();
  assert.equal(wakes.count, 1);
});
