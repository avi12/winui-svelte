import { AudioCategory } from "./category.ts";
import { AudioDeviceError, MicrophoneAccessDeniedError } from "./errors.ts";
import { frameInputSink, frameOutputSource } from "./graph-nodes.ts";
import type { AudioSessionBackend } from "./sources.ts";
import { DeviceInformation } from "#winui/windows/devices/enumeration/DeviceInformation";
import { AudioDeviceNodeCreationStatus } from "#winui/windows/media/audio/AudioDeviceNodeCreationStatus";
import { AudioGraph } from "#winui/windows/media/audio/AudioGraph";
import { AudioGraphCreationStatus } from "#winui/windows/media/audio/AudioGraphCreationStatus";
import { AudioGraphSettings } from "#winui/windows/media/audio/AudioGraphSettings";
import { QuantumSizeSelectionMode } from "#winui/windows/media/audio/QuantumSizeSelectionMode";
import { MediaCategory } from "#winui/windows/media/capture/MediaCategory";
import { AudioRenderCategory } from "#winui/windows/media/render/AudioRenderCategory";

// One AudioGraph for a session: a device output node it always has, a device
// input node tapped by a frame output node for each microphone stream, and a
// frame input node into the output for each speaker stream. Nothing here
// subscribes to an event: dynwinrt delivers none raised on the graph's own
// thread, and a subscription would keep the process from exiting.

const RENDER_CATEGORIES = new Map<AudioCategory, AudioRenderCategory>([
  [AudioCategory.COMMUNICATIONS, AudioRenderCategory.Communications],
  [AudioCategory.SPEECH, AudioRenderCategory.Speech],
  [AudioCategory.MEDIA, AudioRenderCategory.Media],
  [AudioCategory.GAME_CHAT, AudioRenderCategory.GameChat],
  [AudioCategory.OTHER, AudioRenderCategory.Other]
]);

const CAPTURE_CATEGORIES = new Map<AudioCategory, MediaCategory>([
  [AudioCategory.COMMUNICATIONS, MediaCategory.Communications],
  [AudioCategory.SPEECH, MediaCategory.Speech],
  [AudioCategory.MEDIA, MediaCategory.Media],
  [AudioCategory.GAME_CHAT, MediaCategory.GameChat],
  [AudioCategory.OTHER, MediaCategory.Other]
]);

function nameOf({ names, value }: {
  names: Record<string, number>;
  value: number;
}) {
  return Object.entries(names).find(([, number]) => number === value)?.[0] ?? String(value);
}

async function createGraph({ category, samplesPerQuantum }: {
  category: AudioCategory;
  samplesPerQuantum: number | undefined;
}) {
  const settings = new AudioGraphSettings(RENDER_CATEGORIES.get(category) ?? AudioRenderCategory.Other);
  settings.quantumSizeSelectionMode = QuantumSizeSelectionMode.LowestLatency;

  if (samplesPerQuantum !== undefined) {
    settings.quantumSizeSelectionMode = QuantumSizeSelectionMode.ClosestToDesired;
    settings.desiredSamplesPerQuantum = samplesPerQuantum;
  }

  const created = await AudioGraph.createAsync(settings);
  const isCreated = created.status === AudioGraphCreationStatus.Success;
  if (!isCreated) {
    throw new AudioDeviceError({
      message: "The audio graph could not be created",
      status: nameOf({
        names: AudioGraphCreationStatus,
        value: created.status
      })
    });
  }

  return created.graph;
}

async function deviceInputOf({ graph, category, deviceId }: {
  graph: AudioGraph;
  category: MediaCategory;
  deviceId: string | undefined;
}) {
  const device = deviceId === undefined ? undefined : await DeviceInformation.createFromIdAsync(deviceId);
  const created = device === undefined
    ? await graph.createDeviceInputNodeAsync(category, graph.encodingProperties)
    : await graph.createDeviceInputNodeAsync(category, graph.encodingProperties, device);
  const status = nameOf({
    names: AudioDeviceNodeCreationStatus,
    value: created.status
  });
  const isDenied = created.status === AudioDeviceNodeCreationStatus.AccessDenied;
  if (isDenied) {
    throw new MicrophoneAccessDeniedError({
      message: "The microphone privacy switch is off",
      status
    });
  }

  const isCreated = created.status === AudioDeviceNodeCreationStatus.Success;
  if (!isCreated) {
    throw new AudioDeviceError({
      message: "The microphone could not be opened",
      status
    });
  }

  return created.deviceInputNode;
}

/**
 * Builds and starts a session's audio graph with its device output.
 *
 * @param options - `category`: what the audio is for; `samplesPerQuantum`: a quantum asked for, else the lowest latency.
 * @returns The backend a session wraps.
 * @throws {AudioDeviceError} when Windows builds no graph or no output.
 */
export async function createGraphBackend({ category, samplesPerQuantum }: {
  readonly category: AudioCategory;
  readonly samplesPerQuantum: number | undefined;
}) {
  const graph = await createGraph({
    category,
    samplesPerQuantum
  });
  const output = await graph.createDeviceOutputNodeAsync();
  const isOutput = output.status === AudioDeviceNodeCreationStatus.Success;
  if (!isOutput) {
    graph.close();
    throw new AudioDeviceError({
      message: "The speakers could not be opened",
      status: nameOf({
        names: AudioDeviceNodeCreationStatus,
        value: output.status
      })
    });
  }

  const speakers = output.deviceOutputNode;
  const { sampleRate, channelCount } = graph.encodingProperties;
  const format = {
    sampleRate,
    channels: channelCount
  };
  graph.start();
  const backend = {
    ...format,
    samplesPerQuantum: graph.samplesPerQuantum,
    async openMicrophone({ deviceId }) {
      const input = await deviceInputOf({
        graph,
        category: CAPTURE_CATEGORIES.get(category) ?? MediaCategory.Other,
        deviceId
      });
      const tap = graph.createFrameOutputNode();
      input.addOutgoingConnection(tap);
      return frameOutputSource({
        node: tap,
        format,
        onclose: () => input.close()
      });
    },
    openSpeaker() {
      const node = graph.createFrameInputNode(graph.encodingProperties);
      node.addOutgoingConnection(speakers);
      const sink = frameInputSink({
        node,
        format
      });
      return Promise.resolve(sink);
    },
    close() {
      graph.stop();
      speakers.close();
      graph.close();
    }
  } satisfies AudioSessionBackend;
  return backend;
}
