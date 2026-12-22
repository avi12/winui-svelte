import { roInitialize } from "@microsoft/dynwinrt";
import { frameInputSink, frameOutputSource } from "#src/media/audio-stream/graph-nodes.js";
import { startMicrophonePump } from "#src/media/audio-stream/microphone-pump.js";
import { fromPcm16, toPcm16 } from "#src/media/audio-stream/pcm.js";
import { startSpeakerPump } from "#src/media/audio-stream/speaker-pump.js";
import { frequencyOf, sine } from "#src/media/audio-stream/test-support/fakes.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import { AudioDeviceNodeCreationStatus } from "#winui/windows/media/audio/AudioDeviceNodeCreationStatus";
import { AudioGraph } from "#winui/windows/media/audio/AudioGraph";
import { AudioGraphCreationStatus } from "#winui/windows/media/audio/AudioGraphCreationStatus";
import { AudioGraphSettings } from "#winui/windows/media/audio/AudioGraphSettings";
import { QuantumSizeSelectionMode } from "#winui/windows/media/audio/QuantumSizeSelectionMode";
import { AudioRenderCategory } from "#winui/windows/media/render/AudioRenderCategory";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";

// The pumps over a real AudioGraph with no microphone: the speaker pump feeds
// a frame input node, which feeds a frame output node the microphone pump
// reads, and the render device at gain 0 clocks the graph, so nothing is
// heard. It runs only where the owner agrees (WINUI_SVELTE_AUDIO=1) and a
// render device exists.

const CONSENT_VARIABLE = "WINUI_SVELTE_AUDIO";
const TONE = 440;
const SPEAKER_RATE = 24_000;
const MICROPHONE_RATE = 16_000;
const CHUNK_BYTES = 640 * 2;
const RUN_MILLISECONDS = 2000;

initWindowsAppSdk();
roInitialize();

async function loopbackGraph() {
  const settings = new AudioGraphSettings(AudioRenderCategory.Other);
  settings.quantumSizeSelectionMode = QuantumSizeSelectionMode.LowestLatency;
  const created = await AudioGraph.createAsync(settings);
  if (created.status !== AudioGraphCreationStatus.Success) {
    return undefined;
  }

  const { graph } = created;
  const output = await graph.createDeviceOutputNodeAsync();
  if (output.status !== AudioDeviceNodeCreationStatus.Success) {
    graph.close();
    return undefined;
  }

  const format = {
    sampleRate: graph.encodingProperties.sampleRate,
    channels: graph.encodingProperties.channelCount
  };
  const input = graph.createFrameInputNode(graph.encodingProperties);
  const tap = graph.createFrameOutputNode();
  input.addOutgoingConnection(tap);
  input.addOutgoingConnection(output.deviceOutputNode, 0);
  graph.start();
  return {
    graph,
    format,
    sink: frameInputSink({
      node: input,
      format
    }),
    source: frameOutputSource({
      node: tap,
      format,
      onclose: () => undefined
    })
  };
}

test("a tone written to the speaker pump comes back through the microphone pump", async context => {
  const isConsented = process.env[CONSENT_VARIABLE] === "1";
  if (!isConsented) {
    context.skip(`set ${CONSENT_VARIABLE}=1 to open the render device (silently)`);
    return;
  }

  const loopback = await loopbackGraph();
  if (!loopback) {
    context.skip("no render device");
    return;
  }

  const chunks: Uint8Array[] = [];
  const levels: number[] = [];
  const speaker = startSpeakerPump({
    sink: loopback.sink,
    sampleRate: SPEAKER_RATE
  });
  const microphone = startMicrophonePump({
    source: loopback.source,
    sampleRate: MICROPHONE_RATE,
    onchunk: chunk => chunks.push(chunk),
    onlevel: peak => levels.push(peak)
  });
  try {
    const tone = sine({
      frequency: TONE,
      sampleRate: SPEAKER_RATE,
      count: SPEAKER_RATE * RUN_MILLISECONDS / 1000
    }).map(sample => sample / 2);
    assert.equal(speaker.write(toPcm16(tone)), true);
    await delay(RUN_MILLISECONDS);
    context.diagnostic(`graph ${loopback.format.sampleRate} Hz x ${loopback.format.channels}, ${chunks.length} chunks, stats ${JSON.stringify(microphone.stats)}, underruns ${speaker.underruns}`);
    assert.ok(chunks.length > 0);
    assert.ok(chunks.every(chunk => chunk.byteLength === CHUNK_BYTES));
    const heard = fromPcm16(Uint8Array.from(chunks.flatMap(chunk => [...chunk])));
    const loud = heard.filter(sample => Math.abs(sample) > 0.01);
    const frequency = frequencyOf({
      samples: loud,
      sampleRate: MICROPHONE_RATE
    });
    assert.ok(Math.abs(frequency - TONE) < 20, `heard ${frequency} Hz`);
    assert.ok(Math.max(...levels) > 0.4);
    assert.equal(microphone.stats.droppedChunks, 0);
    microphone.isMuted = true;
    speaker.flush();
    assert.ok(speaker.queuedMilliseconds < 1);
  } finally {
    microphone.close();
    speaker.close();
    loopback.graph.stop();
    loopback.graph.close();
  }
});
