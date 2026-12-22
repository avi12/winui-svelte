import assert from "node:assert/strict";
import { test } from "node:test";
import { createMicrophoneStream } from "./microphone-pump.ts";
import { sessionOf } from "./session.ts";
import { createSpeakerStream } from "./speaker-pump.ts";
import { fakeSink, fakeSource } from "./test-support/fakes.ts";

// A session hands its graph to the streams made on it and closes them with it

test("closing the session closes its streams, then the graph", async () => {
  const microphone = fakeSource();
  const speaker = fakeSink();
  const calls: string[] = [];
  const session = sessionOf({
    sampleRate: 48_000,
    channels: 2,
    samplesPerQuantum: 480,
    openMicrophone({ deviceId }) {
      calls.push(`microphone ${deviceId}`);
      return Promise.resolve(microphone.source);
    },
    openSpeaker: () => Promise.resolve(speaker.sink),
    close: () => calls.push("graph")
  });
  assert.equal(session.sampleRate, 48_000);
  await createMicrophoneStream({
    session,
    deviceId: "mic-1",
    onchunk: () => undefined
  });
  await createSpeakerStream({ session });
  await session.close();
  assert.deepEqual(calls, ["microphone mic-1", "graph"]);
  assert.deepEqual(microphone.calls, ["close"]);
  assert.deepEqual(speaker.calls, ["close"]);
});

test("a stream needs a session createAudioSession made, and checks its options", async () => {
  const stranger = {
    sampleRate: 1,
    channels: 1,
    samplesPerQuantum: 1,
    close: () => Promise.resolve()
  };
  await assert.rejects(createSpeakerStream({ session: stranger }), TypeError);
  const session = sessionOf({
    sampleRate: 48_000,
    channels: 2,
    samplesPerQuantum: 480,
    openMicrophone: () => Promise.resolve(fakeSource().source),
    openSpeaker: () => Promise.resolve(fakeSink().sink),
    close: () => undefined
  });
  await assert.rejects(
          createMicrophoneStream({
    session,
    sampleRate: -1,
    onchunk: () => undefined
  }), { name: "ZodError" }
        );
  await session.close();
});
