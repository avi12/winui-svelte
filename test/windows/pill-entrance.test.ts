import { BRIGHT_GREEN, isNear } from "#test/graphics/bright-window.ts";
import type { Color } from "#test/graphics/bright-window.ts";
import { colorAt, devicesOf, grab, openBrightWindow } from "#test/graphics/capture-fixtures.ts";
import type { Report } from "#test/support/example-process.ts";
import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED, reportedNumber } from "#test/support/example-process.ts";
import { roInitialize } from "@microsoft/dynwinrt";
import type { MediaStreamTrack } from "#src/web-apis/capture/media-devices.js";
import { installMediaDevices } from "#src/web-apis/capture/media-devices.js";
import { CropTarget } from "#src/web-apis/capture/screen-capture.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { test } from "node:test";

// The entrance of a pill window (examples/pill-entrance: transparent,
// borderless, on top, sized to its content from its bottom-right corner,
// hidden until shown, its content mounted with an `in:` rise in the same tick
// it is shown), read frame by frame from the screen through
// Windows.Graphics.Capture over a bright green window the test opens behind it.
// The red marker under the pill never moves, so once the window has shown, a
// frame without it is a blank frame or one where the content sits off its
// anchor; the pill's color at its middle is how far the rise has got. The
// windows have to be on the screen the person works at, they are never
// activated, and the test is skipped when another window covers every corner
// of every display or the capture cannot see the bright window.

const TIMEOUT_MILLISECONDS = 300_000;
const CAPTURE_MILLISECONDS = 1500;
const EDGE_INSET = 20;
const MARKER_PROBE_FROM_BOTTOM = 4;
const MARKER_PROBE_FROM_RIGHT = 100;
const MARKER_HEIGHT = 16;
const PILL_HALF_HEIGHT = 30;
const RED = {
  r: 255,
  g: 0,
  b: 0
};
// The green left of the bright window behind the pill at the first frame: the
// pill starts clear, so most of it shows through.
const MOSTLY_CLEAR_GREEN = 150;
// The pill has risen: almost none of the green behind it shows.
const RISEN_GREEN = 8;
const SETTLE_MILLISECONDS = 600;
const BUSY_MILLISECONDS = 300;
// At 60 frames a second a 400 millisecond rise has 24 frames and a 200
// millisecond fade 12: at least half of them show the pill partway.
const RISE_STEPS = 12;
const FADE_STEPS = 6;
// A rise that runs on the composition thread changes on every frame, however
// busy the UI thread is; one stepped by the UI thread stalls for the whole block.
const LONGEST_STILL_MILLISECONDS = 100;
// The content grows during the rise, as text arriving in the pill makes it.
const GROW_AT_MILLISECONDS = 50;
const GROWN_HEIGHT = 40;
// A card's entrance (examples/pill-entrance's `card`): 250 milliseconds, 15
// frames, of which at least 5 show the card partway, after a startup that
// keeps the window from drawing for longer than the whole entrance.
const CARD_STEPS = 5;
const STARTUP_MILLISECONDS = 400;
// The dock's sink: 260 milliseconds, 15 frames, of which at least 5 show the pill partway.
const SINK_STEPS = 5;
// The icon button above the card: 40 pixels, its background 8 from its left
// edge and its glyph at its middle, 300 pixels left of the window's right edge.
const PILL_WIDTH = 300;
const BUTTON_SIZE = 40;
const BUTTON_BACKGROUND_INSET = 8;
const GLYPH_REACH = 6;
const GLYPH_OFFSETS = Array.from({ length: GLYPH_REACH * 2 + 1 }, (_, i) => i - GLYPH_REACH);
const BLUE = {
  r: 0,
  g: 0,
  b: 255
};
const YELLOW = {
  r: 255,
  g: 255,
  b: 0
};

// Shown where the person works, not kept in the background as a test window is.
const NOT_BACKGROUND = { WINUI_SVELTE_BACKGROUND: "" };

interface Seen {
  time: number;
  marker: Color;
  pill: Color;
  button: Color;
  glyph: Color;
}

interface Point {
  x: number;
  y: number;
}

interface Probes {
  readonly track: MediaStreamTrack;
  readonly marker: {
    x: number;
    y: number;
  };
  readonly pill: Point;
  readonly button: Point;
  readonly glyph: Point;
}

if (IS_WINDOWS_APP_SDK_RESTORED) {
  roInitialize();
  initWindowsAppSdk();
}

function isSame({ before, after }: {
  before: Seen | undefined;
  after: Seen;
}) {
  return JSON.stringify([before?.marker, before?.pill, before?.button, before?.glyph]) ===
    JSON.stringify([after.marker, after.pill, after.button, after.glyph]);
}

// Only the frames that differ from the one before: a grab returns the newest frame, often again.
function changesOf(seen: readonly Seen[]) {
  return seen.filter((frame, i) => !isSame({
    before: seen[i - 1],
    after: frame
  }));
}

function logOf({ seen, info }: {
  seen: readonly Seen[];
  info: Report;
}) {
  const frames = changesOf(seen).map(({ time, marker, pill, button, glyph }) => `${time}ms marker ${JSON.stringify(marker)} pill ${JSON.stringify(pill)} button ${JSON.stringify(button)} glyph ${JSON.stringify(glyph)}`);
  return [JSON.stringify(info), ...frames].join("\n");
}

// The yellowest pixel across the middle of the button, where the plus glyph's
// bar is, whatever its stroke width
function glyphColorOf({ frame, middle }: {
  frame: Parameters<typeof colorAt>[0]["frame"];
  middle: Point;
}) {
  const colors = GLYPH_OFFSETS.map(offset => colorAt({
    frame,
    x: middle.x + offset,
    y: middle.y
  }));
  let yellowest = colors[0];
  for (const color of colors) {
    const isYellower = yellowest === undefined || color.r + color.g - color.b > yellowest.r + yellowest.g - yellowest.b;
    if (isYellower) {
      yellowest = color;
    }
  }

  return yellowest ?? colorAt({
    frame,
    ...middle
  });
}

// Shows the pill and reads the screen until the entrance is long over.
async function watchEntrance({ example, probes, show }: {
  example: ExampleProcess;
  probes: Probes;
  show: Report;
}) {
  const seen = await watchFor({
    probes,
    milliseconds: CAPTURE_MILLISECONDS,
    send: () => example.send(show)
  });
  const info = await example.ask({
    command: {
      cmd: "info"
    },
    kind: "info"
  });
  const hidden = await watchFor({
    probes,
    milliseconds: SETTLE_MILLISECONDS,
    send: () => example.ask({
      command: {
        cmd: "hide"
      },
      kind: "hide"
    })
  });
  return {
    seen,
    hidden,
    log: logOf({
      seen,
      info
    })
  };
}

// Reads the probes from the screen for a while after `send`.
async function watchFor({ probes, milliseconds, send }: {
  probes: Probes;
  milliseconds: number;
  send: () => unknown;
}) {
  const seen: Seen[] = [];
  const start = performance.now();
  await send();
  while (performance.now() - start < milliseconds) {
    const frame = await grab(probes.track);
    seen.push({
      time: Math.round(performance.now() - start),
      marker: colorAt({
        frame,
        ...probes.marker
      }),
      pill: colorAt({
        frame,
        ...probes.pill
      }),
      button: colorAt({
        frame,
        ...probes.button
      }),
      glyph: glyphColorOf({
        frame,
        middle: probes.glyph
      })
    });
  }

  return seen;
}

// The frames from the first that shows the window: none is blank or has its
// content off the anchor, the first shows the rise at its start, and the last
// the pill in place. `resizes` is how many times the window is resized after
// it shows: for each, one frame may show the content it had before, from the
// window's new top (the marker where the pill's middle is), since Windows moves
// a window's edges before WinUI has drawn it at its new size, and nothing ties
// the two to one frame.
function assertWholeEntrance({ seen, log, resizes = 0, steps = RISE_STEPS }: {
  seen: readonly Seen[];
  log: string;
  resizes?: number;
  steps?: number;
}) {
  function because(reason: string) {
    return [`${reason}:`, log].join("\n");
  }

  const first = seen.findIndex(({ marker }) => isNear({
    color: marker,
    expected: RED
  }));
  assert.ok(first !== -1, because("the window showed"));
  const shown = seen.slice(first);
  const missing = changesOf(shown).filter(({ marker }) => !isNear({
    color: marker,
    expected: RED
  }));
  const stale = missing.filter(({ pill }) => isNear({
    color: pill,
    expected: RED
  }));
  const blank = missing.find(frame => !stale.includes(frame));
  assert.equal(blank, undefined, because("every frame after the first shows the marker where it is"));
  assert.ok(stale.length <= resizes, because("at most one frame for each resize shows the content from before it"));
  const firstPill = seen[first]?.pill;
  assert.ok(firstPill !== undefined && firstPill.g >= MOSTLY_CLEAR_GREEN, because("the first frame shows the rise at its start, the pill nearly clear"));
  const last = seen.at(-1)?.pill;
  assert.ok(last !== undefined && last.g <= RISEN_GREEN, because("the rise ends with the pill in place"));
  const inBetween = new Set(changesOf(shown).filter(({ pill }) => pill.g > RISEN_GREEN && pill.g < (firstPill?.g ?? 0)).map(({ pill }) => pill.g));
  assert.ok(inBetween.size >= steps, because(`at least ${steps} frames show the pill partway, not ${inBetween.size}`));
  return shown;
}

// The longest the pill stays the same while it is still rising.
function longestStill(shown: readonly Seen[]) {
  const rising = changesOf(shown).filter(({ pill }) => pill.g > RISEN_GREEN);
  const risen = changesOf(shown).find(({ pill }) => pill.g <= RISEN_GREEN);
  const times = [...rising, ...risen === undefined ? [] : [risen]].map(({ time }) => time);
  return Math.max(0, ...times.slice(1).map((time, i) => time - (times[i] ?? time)));
}

async function openProbes({ context, example }: {
  context: TestContext;
  example: ExampleProcess;
}) {
  const found = await openBrightWindow();
  if (found === null) {
    context.skip("another window covers the bright one on every display, so the screen cannot be read");
    return null;
  }

  const { bright, monitor } = found;
  const placed = await example.ask({
    command: {
      cmd: "place",
      x: bright.x + bright.width - EDGE_INSET,
      y: bright.y + bright.height - EDGE_INSET
    },
    kind: "place"
  });
  const scale = reportedNumber({
    report: placed,
    field: "scale"
  });
  const stream = await devicesOf().getDisplayMedia({
    video: {
      monitor
    }
  });
  const [track] = stream.getVideoTracks();
  assert.ok(track !== undefined, "the stream has a video track");
  const crop = CropTarget.fromRect({
    x: bright.x - monitor.x,
    y: bright.y - monitor.y,
    width: bright.width,
    height: bright.height
  });
  await track.cropTo(crop);
  const marker = {
    x: bright.width - EDGE_INSET - MARKER_PROBE_FROM_RIGHT,
    y: bright.height - EDGE_INSET - MARKER_PROBE_FROM_BOTTOM
  };
  const buttonLeft = bright.width - EDGE_INSET - Math.round(PILL_WIDTH * scale);
  const buttonMiddle = bright.height - EDGE_INSET - Math.round((MARKER_HEIGHT + PILL_HALF_HEIGHT * 2 + BUTTON_SIZE / 2) * scale);
  const probes = {
    track,
    marker,
    pill: {
      x: marker.x,
      y: bright.height - EDGE_INSET - Math.round((MARKER_HEIGHT + PILL_HALF_HEIGHT) * scale)
    },
    button: {
      x: buttonLeft + Math.round(BUTTON_BACKGROUND_INSET * scale),
      y: buttonMiddle
    },
    glyph: {
      x: buttonLeft + Math.round(BUTTON_SIZE / 2 * scale),
      y: buttonMiddle
    }
  };
  const before = colorAt({
    frame: await grab(track),
    ...marker
  });
  const isBrightSeen = isNear({
    color: before,
    expected: BRIGHT_GREEN
  });
  return {
    found,
    probes,
    isBrightSeen,
    before
  };
}

test("a hidden pill window shown with an in: rise presents every frame of it, from its start, and stays on its anchor as it grows", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async context => {
  const uninstallDevices = installMediaDevices();
  const example = ExampleProcess.start({
    entry: "examples/pill-entrance/main.ts",
    env: NOT_BACKGROUND
  });
  const opened = await openProbes({
    context,
    example
  });
  try {
    if (opened === null) {
      return;
    }

    if (!opened.isBrightSeen) {
      context.skip(`the capture does not show the bright window where it is (${JSON.stringify(opened.before)})`);
      return;
    }

    const { probes } = opened;
    await context.test("the first frame shows the rise at its start, and no frame is blank", async () => {
      assertWholeEntrance(
        await watchEntrance({
          example,
          probes,
          show: {
            cmd: "show"
          }
        })
      );
    });

    await context.test("the rise goes on frame by frame while the UI thread is busy", async () => {
      const watched = await watchEntrance({
        example,
        probes,
        show: {
          cmd: "show",
          busy: BUSY_MILLISECONDS
        }
      });
      const still = longestStill(assertWholeEntrance(watched));
      assert.ok(still <= LONGEST_STILL_MILLISECONDS, `the pill held still for ${still} ms while it rose:\n${watched.log}`);
    });

    await context.test("content that grows during the rise grows the window upward, laid out from its bottom", async () => {
      const watched = await watchEntrance({
        example,
        probes,
        show: {
          cmd: "show",
          grow: GROWN_HEIGHT,
          growAfter: GROW_AT_MILLISECONDS
        }
      });
      assertWholeEntrance({
        ...watched,
        resizes: 1
      });
    });

    await context.test("element.animate() with a curve runs frame by frame, from its start", async () => {
      assertWholeEntrance(
        await watchEntrance({
          example,
          probes,
          show: {
            cmd: "show",
            entrance: "animate"
          }
        })
      );
    });

    await context.test("an in:fade runs frame by frame, from its start", async () => {
      const watched = await watchEntrance({
        example,
        probes,
        show: {
          cmd: "show",
          entrance: "fade"
        }
      });
      assertWholeEntrance({
        ...watched,
        steps: FADE_STEPS
      });
    });

    await context.test("a card animated as its hidden window shows starts with the first frame drawn, under a styled button", async () => {
      const watched = await watchEntrance({
        example,
        probes,
        show: {
          cmd: "show",
          entrance: "card",
          startup: STARTUP_MILLISECONDS
        }
      });
      const shown = assertWholeEntrance({
        ...watched,
        resizes: 1,
        steps: CARD_STEPS
      });
      function because(reason: string) {
        return [`${reason}:`, watched.log].join("\n");
      }

      const unstyled = changesOf(shown).find(({ button, glyph }) => !isNear({
        color: button,
        expected: BLUE
      }) || !isNear({
        color: glyph,
        expected: YELLOW
      }));
      assert.equal(unstyled, undefined, because("every frame shows the button styled, with its glyph"));
    });

    await context.test("a dock built once and kept, with a CSS transform-origin, rises on show and sinks on hide, frame by frame", async () => {
      const watched = await watchEntrance({
        example,
        probes,
        show: {
          cmd: "show",
          entrance: "dock"
        }
      });
      assertWholeEntrance({
        ...watched,
        resizes: 1
      });
      const sinking = new Set(changesOf(watched.hidden).filter(({ pill }) => pill.g > RISEN_GREEN && pill.g < BRIGHT_GREEN.g).map(({ pill }) => pill.g));
      const sinkLog = logOf({
        seen: watched.hidden,
        info: {}
      });
      assert.ok(sinking.size >= SINK_STEPS, [`at least ${SINK_STEPS} frames show the pill partway as it sinks, not ${sinking.size}:`, sinkLog].join("\n"));
    });

    probes.track.stop();
    example.send({ cmd: "close" });
    assert.equal(await example.exited, 0, "closing the window ends the example");
  } finally {
    example.kill();
    uninstallDevices();
    opened?.found.window.close();
  }
});
