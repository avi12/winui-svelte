import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { roInitialize } from "@microsoft/dynwinrt";
import { DeviceClass } from "#src/devices/bindings.js";
import { findAllDevices } from "#src/devices/discovery/find-devices.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// The media example (examples/media-elements) in a real WinUI window, off screen and
// never activated: Images made from bytes, a data URI, a file path, SVG
// markup and raw pixels (a WriteableBitmap) show the pixels they were made from, a bad image raises ImageFailed,
// and a MediaPlayer with no window plays a generated WAV to its end (skipped
// where Windows lists no audio render device, such as a desktop of its own).

const TIMEOUT_MILLISECONDS = 300_000;
const IMAGE_SIZE = 4;
const COLOR_TOLERANCE = 40;
const LOAD_MILLISECONDS = 1500;
const ENDED_WAIT_MILLISECONDS = 15_000;
const POLL_MILLISECONDS = 250;
const PLAYING = 3;
const NO_AUDIO_OUTPUT = "this desktop has no audio render device to play the WAV on";

async function hasAudioOutput() {
  if (!IS_WINDOWS_APP_SDK_RESTORED) {
    return false;
  }

  initWindowsAppSdk();
  roInitialize();
  const outputs = await findAllDevices({ deviceClass: DeviceClass.AudioRender });
  return outputs.length > 0;
}

const CAN_PLAY_AUDIO = await hasAudioOutput();

function missingEvents({ report, expected }: {
  report: Record<string, unknown>;
  expected: string[];
}) {
  const seen = Array.isArray(report["events"]) ? report["events"] : [];
  return expected.filter(name => !seen.includes(name));
}

function isNear({ actual, expected }: {
  actual: unknown;
  expected: number[];
}) {
  const isColor = Array.isArray(actual);
  return isColor && expected.every((channel, i) => Math.abs(Number(actual[i]) - channel) <= COLOR_TOLERANCE);
}

function rendered({ report, key }: {
  report: Record<string, unknown>;
  key: string;
}) {
  const value = report[key];
  assert.ok(typeof value === "object" && value !== null, `${key} was rendered`);
  return Object.fromEntries(Object.entries(value));
}

function assertColors({ report, key, left, right }: {
  report: Record<string, unknown>;
  key: string;
  left: number[];
  right: number[];
}) {
  const colors = rendered({
    report,
    key
  });
  assert.ok(
    isNear({
      actual: colors["left"],
      expected: left
    }), `${key}: the left half is ${left}`
  );
  assert.ok(
    isNear({
      actual: colors["right"],
      expected: right
    }), `${key}: the right half is ${right}`
  );
}

test("images made from bytes, a data URI, a file and SVG show their pixels", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const example = ExampleProcess.start({ entry: "examples/media-elements/main.ts" });
  try {
    await example.ask({
      command: {
        cmd: "images"
      },
      kind: "images"
    });
    await new Promise(resolve => setTimeout(resolve, LOAD_MILLISECONDS));
    const report = await example.ask({
      command: {
        cmd: "images"
      },
      kind: "images"
    });
    assert.equal(report["pngWidth"], IMAGE_SIZE, "the PNG's natural width");
    assert.equal(report["pngHeight"], IMAGE_SIZE, "the PNG's natural height");
    assert.equal(report["dataUriWidth"], IMAGE_SIZE, "the data URI decodes to the same PNG");
    const opened = report["opened"];
    for (const name of ["bytes", "dataUri", "svg", "file"]) {
      assert.ok(Array.isArray(opened) && opened.includes(name), `${name} raised ImageOpened`);
    }

    assert.ok(
      "broken" in rendered({
        report,
        key: "failures"
      }), "bad bytes fail with an error the app is told of"
    );
    assertColors({
      report,
      key: "bytes",
      left: [255, 0, 0, 255],
      right: [0, 0, 255, 255]
    });
    assertColors({
      report,
      key: "svg",
      left: [0, 255, 0, 255],
      right: [255, 255, 0, 255]
    });
    assertColors({
      report,
      key: "file",
      left: [255, 0, 0, 255],
      right: [0, 0, 255, 255]
    });

    assertColors({
      report,
      key: "pixels",
      left: [255, 0, 0, 255],
      right: [0, 0, 255, 255]
    });
    example.send({ cmd: "repaint" });
    await new Promise(resolve => setTimeout(resolve, LOAD_MILLISECONDS));
    const repainted = await example.ask({
      command: {
        cmd: "images"
      },
      kind: "images"
    });
    assertColors({
      report: repainted,
      key: "pixels",
      left: [0, 255, 0, 255],
      right: [255, 255, 0, 255]
    });

    example.send({ cmd: "close" });
    assert.equal(await example.exited, 0);
  } finally {
    example.kill();
  }
});

test("speech raises its start, boundaries and end from the player's events, at volume 0", {
  skip: CAN_PLAY_AUDIO ? false : NO_AUDIO_OUTPUT,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const example = ExampleProcess.start({ entry: "examples/media-elements/main.ts" });
  try {
    const { spoken } = await example.ask({
      command: {
        cmd: "speak"
      },
      kind: "speech"
    });
    assert.ok(Array.isArray(spoken));
    assert.equal(spoken[0], "start");
    assert.equal(spoken.at(-1), "end");
    for (const kind of ["word", "sentence", "mark"]) {
      assert.ok(spoken.includes(kind), `a ${kind} boundary was raised`);
    }

    example.send({ cmd: "close" });
    assert.equal(await example.exited, 0);
  } finally {
    example.kill();
  }
});

test("a MediaPlayer with no window plays a WAV: state and position advance to the end", {
  skip: CAN_PLAY_AUDIO ? false : NO_AUDIO_OUTPUT,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const example = ExampleProcess.start({ entry: "examples/media-elements/main.ts" });
  try {
    let report = await example.ask({
      command: {
        cmd: "play"
      },
      kind: "audio"
    });
    const states = new Set<unknown>();
    const deadline = Date.now() + ENDED_WAIT_MILLISECONDS;
    while (report["isEnded"] !== true && Date.now() < deadline) {
      states.add(report["playbackState"]);
      await new Promise(resolve => setTimeout(resolve, POLL_MILLISECONDS));
      report = await example.ask({
        command: {
          cmd: "audio"
        },
        kind: "audio"
      });
    }

    assert.equal(report["isEnded"], true, "the media played to its end");
    assert.ok(Number(report["naturalDuration"]) > 0, "the duration is known");
    assert.ok(Number(report["position"]) >= Number(report["naturalDuration"]), "the position reached the duration");
    assert.ok(states.has(PLAYING) || Number(report["position"]) > 0, "the player played");

    assert.deepEqual(
      missingEvents({
        report,
        expected: ["currentStateChanged", "mediaEnded", "mediaOpened", "sourceChanged"]
      }), []
    );

    await example.ask({
      command: {
         cmd: "change" 
      },
      kind: "audio"
    });
    const changes = ["isMutedChanged", "mediaFailed", "mediaPlayerRateChanged", "seekCompleted", "volumeChanged"];
    const changesDeadline = Date.now() + ENDED_WAIT_MILLISECONDS;
    do {
      await new Promise(resolve => setTimeout(resolve, POLL_MILLISECONDS));
      report = await example.ask({
        command: {
           cmd: "audio" 
        },
        kind: "audio"
      });
    } while (
      missingEvents({
        report,
        expected: changes
      }).length > 0 && Date.now() < changesDeadline
    );

    assert.deepEqual(
      missingEvents({
        report,
        expected: changes
      }), []
    );
    assert.equal(report["isMuted"], true, "state follows IsMutedChanged");

    example.send({ cmd: "close" });
    assert.equal(await example.exited, 0);
  } finally {
    example.kill();
  }
});
