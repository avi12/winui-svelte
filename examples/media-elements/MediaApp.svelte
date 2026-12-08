<script lang="ts">
  import { sineWav, twoColorPng, twoColorSvg } from "./samples.ts";
  import type { ExampleCommand, ExampleHost } from "#examples/harness/contract.ts";
  import { windowsSpeechSynthesisBackend } from "#src/web-apis/speech/speech-synthesis-source.js";
  import { projectAs } from "#src/winui.js";
  import type { Image as ImageControl } from "#winui/microsoft/ui/xaml/controls/Image";
  import { BitmapImage as BitmapImageSource } from "#winui/microsoft/ui/xaml/media/imaging/BitmapImage";
  import { RenderTargetBitmap } from "#winui/microsoft/ui/xaml/media/imaging/RenderTargetBitmap";
  import { writeFileSync } from "node:fs";
  import { tmpdir } from "node:os";
  import path from "node:path";
  import { SvelteMap, SvelteSet } from "svelte/reactivity";
  import { control, flush } from "winui-svelte";
  import { BitmapImage, Image, StackPanel, Window } from "winui-svelte/components";
  import {
    bitmapImageOf,
    createMediaPlayer,
    mediaSourceOfBytes,
    setBitmapPixels,
    svgImageSourceOf,
    writeableBitmapOf
  } from "winui-svelte/media";
  import { exitApplication } from "winui-svelte/window";
  import { z } from "zod";

  const WINDOW_HEIGHT = 420;
  const WINDOW_WIDTH = 360;
  const IMAGE_SIZE = 16;
  const PIXEL_BYTES = 4;
  const TONE_MILLISECONDS = 400;
  const SPOKEN_SSML = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'>"
    + "One two <mark name='middle'/> three.</speak>";
  const BAD_BYTE_COUNT = 3;
  const BAD_BYTES = new Uint8Array(BAD_BYTE_COUNT);
  const QUARTERS = 4;
  const LEFT_QUARTER = 1 / QUARTERS;
  const RIGHT_QUARTER = 1 - LEFT_QUARTER;
  const RED = {
    r: 255,
    g: 0,
    b: 0,
    a: 255
  };
  const BLUE = {
    r: 0,
    g: 0,
    b: 255,
    a: 255
  };

  interface Props {
    // The harness's, handed over once: it never changes.
    host: ExampleHost;
  }

  const { host }: Props = $props();
  const png = twoColorPng({
    width: 4,
    height: 4,
    left: RED,
    right: BLUE
  });
  const PNG_PATH = path.join(tmpdir(), `winui-svelte-media-${process.pid}.png`);
  writeFileSync(PNG_PATH, png);
  const failures = new SvelteMap<string, string>();
  const fromBytes = bitmapImageOf({ source: png });
  const fromDataUri = bitmapImageOf({ source: `data:image/png;base64,${Buffer.from(png).toString("base64")}` });
  const broken = bitmapImageOf({
    source: BAD_BYTES,
    onFailed: error => failures.set("broken", String(error))
  });
  const svg = svgImageSourceOf({
    source: twoColorSvg({
      size: IMAGE_SIZE,
      left: "#00ff00",
      right: "#ffff00"
    }),
    rasterizePixelWidth: IMAGE_SIZE * 2,
    rasterizePixelHeight: IMAGE_SIZE * 2
  });
  const rawPixels = new Uint8Array(IMAGE_SIZE * IMAGE_SIZE * PIXEL_BYTES);
  const GREEN = {
    r: 0,
    g: 255,
    b: 0,
    a: 255
  };
  const YELLOW = {
    r: 255,
    g: 255,
    b: 0,
    a: 255
  };
  function paintHalves({ left, right }: {
    left: typeof RED;
    right: typeof RED;
  }) {
    for (let iPixel = 0; iPixel < IMAGE_SIZE * IMAGE_SIZE; iPixel++) {
      const isLeft = iPixel % IMAGE_SIZE < IMAGE_SIZE / 2;
      const { r, g, b, a } = isLeft ? left : right;
      rawPixels.set([r, g, b, a], iPixel * PIXEL_BYTES);
    }
  }
  paintHalves({
    left: RED,
    right: BLUE
  });
  const writeable = writeableBitmapOf({
    width: IMAGE_SIZE,
    height: IMAGE_SIZE,
    pixels: rawPixels
  });
  const natives = new SvelteMap<string, ImageControl>();
  const CHANGED_VOLUME = 0.01;
  const CHANGED_RATE = 2;
  const opened = new SvelteSet<string>();
  const mediaEvents = new SvelteSet<string>();
  let player: ReturnType<typeof createMediaPlayer> | undefined;

  function track(name: string) {
    return control<ImageControl>(native => {
      natives.set(name, native);
    });
  }

  const failureSchema = z.tuple([z.unknown(), z.object({ errorMessage: z.string() })]);

  function failureMessage(args: unknown[]) {
    const parsed = failureSchema.safeParse(args);
    return parsed.success ? parsed.data[1].errorMessage : "unknown";
  }

  function imageEvents(name: string) {
    return {
      onimageopened: () => opened.add(name),
      onimagefailed: (...args: unknown[]) => failures.set(name, failureMessage(args))
    };
  }

  // The colors a rendered Image shows a quarter and three quarters across.
  async function colorsOf(name: string) {
    const native = natives.get(name);
    if (!native) {
      return null;
    }

    const bitmap = new RenderTargetBitmap();
    await bitmap.renderAsync(native);
    const bytes = (await bitmap.getPixelsAsync()).toBuffer();
    const { pixelWidth, pixelHeight } = bitmap;
    function pixelAt(fraction: number) {
      const start = (Math.floor(pixelHeight / 2) * pixelWidth + Math.floor(pixelWidth * fraction)) * PIXEL_BYTES;
      const [blue = 0, green = 0, red = 0, alpha = 0] = bytes.subarray(start, start + PIXEL_BYTES);
      return [red, green, blue, alpha];
    }

    return {
      width: pixelWidth,
      left: pixelAt(LEFT_QUARTER),
      right: pixelAt(RIGHT_QUARTER)
    };
  }

  async function reportImages() {
    flush();
    host.report({
      kind: "images",
      opened: [...opened].sort(),
      failures: Object.fromEntries(failures),
      pngWidth: projectAs(fromBytes, BitmapImageSource).pixelWidth,
      pngHeight: projectAs(fromBytes, BitmapImageSource).pixelHeight,
      dataUriWidth: projectAs(fromDataUri, BitmapImageSource).pixelWidth,
      bytes: await colorsOf("bytes"),
      svg: await colorsOf("svg"),
      file: await colorsOf("file"),
      pixels: await colorsOf("pixels")
    });
  }

  function repaint() {
    paintHalves({
      left: GREEN,
      right: YELLOW
    });
    setBitmapPixels({
      source: writeable,
      width: IMAGE_SIZE,
      height: IMAGE_SIZE,
      pixels: rawPixels
    });
  }

  async function playTone() {
    player?.dispose();
    mediaEvents.clear();
    function seen(name: string) {
      return () => {
        mediaEvents.add(name);
      };
    }

    player = createMediaPlayer({
      volume: 0,
      onSourceChanged: seen("sourceChanged"),
      onMediaOpened: seen("mediaOpened"),
      onCurrentStateChanged: seen("currentStateChanged"),
      onMediaEnded: seen("mediaEnded"),
      onVolumeChanged: seen("volumeChanged"),
      onIsMutedChanged: seen("isMutedChanged"),
      onMediaPlayerRateChanged: seen("mediaPlayerRateChanged"),
      onSeekCompleted: seen("seekCompleted"),
      onMediaFailed: seen("mediaFailed")
    });
    player.player.source = await mediaSourceOfBytes({
      bytes: sineWav(TONE_MILLISECONDS),
      contentType: "audio/wav"
    });
    player.player.play();
  }

  // Raises the events the playback itself does not, then a source that cannot open.
  async function changeAudio() {
    if (!player) {
      return;
    }

    player.player.volume = CHANGED_VOLUME;
    player.player.isMuted = true;
    player.player.playbackRate = CHANGED_RATE;
    player.player.playbackSession.position = { duration: 0n };
    player.player.source = await mediaSourceOfBytes({
      bytes: new Uint8Array(1),
      contentType: "audio/wav"
    });
  }

  function reportAudio() {
    host.report({
      kind: "audio",
      playbackState: player?.state.playbackState ?? null,
      position: player?.state.position ?? null,
      naturalDuration: player?.state.naturalDuration ?? null,
      isEnded: player?.state.isEnded ?? false,
      volume: player?.state.volume ?? null,
      isMuted: player?.state.isMuted ?? null,
      events: [...mediaEvents].sort()
    });
  }

  // Speaks at volume 0: nothing is audible, and the events arrive as they would at any volume.
  function speak() {
    const spoken: string[] = [];
    function done(end: string) {
      spoken.push(end);
      host.report({
        kind: "speech",
        spoken
      });
    }

    windowsSpeechSynthesisBackend().speak({
      request: {
        text: SPOKEN_SSML,
        isSsml: true,
        voiceId: "",
        language: "en-US",
        rate: 1,
        pitch: 1,
        volume: 0,
        punctuationSilence: "default",
        appendedSilence: "default"
      },
      listener: {
        onStart: () => spoken.push("start"),
        onBoundary: boundary => spoken.push(boundary.kind),
        onEnd: () => done("end"),
        onError: done
      }
    });
  }

  function reportError(error: unknown) {
    host.report({
      kind: "error",
      message: String(error)
    });
  }

  const commands = new Map<string, (command: ExampleCommand) => void>([
    ["images", () => reportImages().catch(reportError)],
    ["repaint", repaint],
    ["play", () => playTone().then(reportAudio).catch(reportError)],
    ["audio", reportAudio],
    ["change", () => changeAudio().then(reportAudio).catch(reportError)],
    ["speak", speak],
    ["close", () => exitApplication()]
  ]);
  // svelte-ignore state_referenced_locally
  host.onCommand(command => commands.get(String(command["cmd"]))?.(command));
</script>

<Window
  height={WINDOW_HEIGHT}
  onclosed={exitApplication}
  title="Media example"
  width={WINDOW_WIDTH}
>
  <StackPanel>
    <Image style:width="{IMAGE_SIZE}px" style:height="{IMAGE_SIZE}px" {@attach track("bytes")} source={fromBytes} {...imageEvents("bytes")} />
    <Image style:width="{IMAGE_SIZE}px" style:height="{IMAGE_SIZE}px" {@attach track("dataUri")} source={fromDataUri} {...imageEvents("dataUri")} />
    <Image style:width="{IMAGE_SIZE}px" style:height="{IMAGE_SIZE}px" {@attach track("svg")} source={svg} {...imageEvents("svg")} />
    <Image style:width="{IMAGE_SIZE}px" style:height="{IMAGE_SIZE}px" {@attach track("pixels")} source={writeable} {...imageEvents("pixels")} />
    <Image style:width="{IMAGE_SIZE}px" style:height="{IMAGE_SIZE}px" {@attach track("broken")} source={broken} {...imageEvents("broken")} />
    <Image style:width="{IMAGE_SIZE}px" style:height="{IMAGE_SIZE}px" {@attach track("file")} {...imageEvents("file")}>
      {#snippet source()}
        <BitmapImage decodePixelWidth={IMAGE_SIZE} uriSource={PNG_PATH} />
      {/snippet}
    </Image>
  </StackPanel>
</Window>
