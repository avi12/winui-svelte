import { paintBackground } from "./background.ts";
import type { PaintedBox } from "./background.ts";
import { drawLayers } from "./layers-surface.ts";
import { readBackgroundSpec } from "#src/css/parse/background/background-schema.js";
import type { BackgroundSpec } from "#src/css/parse/background/background-schema.js";
import { MaskSourceKind } from "#src/css/parse/paint/mask/mask-schema.js";
import type { BackgroundFiles, LayersHost } from "#src/css/translate/paint/background/background-group.js";
import { XAML_NAMESPACES } from "#src/css/translate/engine/cascade.js";
import { decodeDataUri, isDataUri } from "#src/media/data-uri.js";
import { read } from "#src/renderer/host/values/reflect.js";
import { loadBitmap, sharedDevice } from "#src/win2d/canvas/resources.js";
import { projectAs } from "#winui/lifetime";
import type { CanvasBitmap } from "#winui/microsoft/graphics/canvas/CanvasBitmap";
import { Border } from "#winui/microsoft/ui/xaml/controls/Border";
import { ElementTheme } from "#winui/microsoft/ui/xaml/ElementTheme";
import { XamlReader } from "#winui/microsoft/ui/xaml/markup/XamlReader";
import { ImageBrush } from "#winui/microsoft/ui/xaml/media/ImageBrush";
import { ImageSource } from "#winui/microsoft/ui/xaml/media/ImageSource";
import { SolidColorBrush } from "#winui/microsoft/ui/xaml/media/SolidColorBrush";

const HEX_RADIX = 16;
const CHANNEL_DIGITS = 2;
// How many images are kept decoded: a rule names few, and each element that shows one asks again.
const MOST_IMAGES = 32;
const loading = new Map<string, Promise<CanvasBitmap>>();

function bitmapOf(address: string) {
  const known = loading.get(address);
  const isKnown = known !== undefined;
  if (isKnown) {
    return known;
  }

  const bitmap = loadBitmap({
    creator: sharedDevice(),
    source: isDataUri(address) ? decodeDataUri(address).bytes : address
  });
  loading.set(address, bitmap);
  const [oldest] = loading.keys();
  const isFull = loading.size > MOST_IMAGES && oldest !== undefined;
  if (isFull) {
    // An element that shows it holds it still
    loading.delete(oldest);
  }

  // A file that failed may be there the next time
  bitmap.catch(() => loading.delete(address));
  return bitmap;
}

async function loadImages({ spec, files }: {
  spec: BackgroundSpec;
  files: BackgroundFiles;
}) {
  const urls = new Set(spec.layers.flatMap(({ source }) => (source.kind === MaskSourceKind.IMAGE ? [source.url] : [])));
  return new Map(await Promise.all([...urls].map(async url => [url, await bitmapOf(files.addressOf(url))] as const)));
}

function hex(channel: number) {
  return channel.toString(HEX_RADIX).padStart(CHANNEL_DIGITS, "0");
}

// The color a brush of WinUI's has in the theme of the element, read off an element that shows it.
function brushColor({ key, control }: {
  key: string;
  control: object;
}) {
  const theme = read(control, "actualTheme") === ElementTheme.Dark ? "Dark" : "Light";
  const sample = projectAs(XamlReader.load(`<Border ${XAML_NAMESPACES} RequestedTheme="${theme}"><Border.Child><Border Background="{ThemeResource ${key}}"/></Border.Child></Border>`), Border);
  const { a: alpha, r: red, g: green, b: blue } = projectAs(projectAs(sample.child, Border).background, SolidColorBrush).color;
  return `#${[alpha, red, green, blue].map(hex).join("")}`;
}

function colorOf({ spec, control }: {
  spec: BackgroundSpec;
  control: object;
}) {
  const { color } = spec;
  const isKey = typeof color === "object" && color !== null;
  return isKey ? brushColor({
    key: color.key,
    control
  }) : color;
}

/** What paints a background in layers: a Win2D surface per element, drawn once its images have loaded and again when the element's size or theme changes. */
export function createLayersHost(files: BackgroundFiles) {
  return {
    paintLayers({ control, json }) {
      const spec = readBackgroundSpec(json);
      let isGone = false;
      let takeOff: (() => void) | null = null;
      function paintingOf({ box, bitmaps }: {
        box: PaintedBox;
        bitmaps: ReadonlyMap<string, CanvasBitmap>;
      }) {
        const color = colorOf({
          spec,
          control
        });
        return {
          key: `${box.width}x${box.height}@${box.scale} ${color}`,
          create() {
            const brush = new ImageBrush();
            brush.imageSource = projectAs(
                                  drawLayers({
              control,
              box,
              color,
              clip: spec.clip,
              layers: spec.layers,
              bitmaps
            }), ImageSource
                                );
            return brush;
          }
        };
      }

      loadImages({
        spec,
        files
      }).then(bitmaps => {
        takeOff = isGone ? null : paintBackground({
          control,
          isThemed: typeof spec.color === "object" && spec.color !== null,
          paintingOf: box => paintingOf({
            box,
            bitmaps
          })
        });
      }).catch((error: unknown) => {
        process.stderr.write(`background-image: ${error instanceof Error ? error.message : String(error)}\n`);
      });
      return () => {
        isGone = true;
        takeOff?.();
      };
    }
  } satisfies LayersHost;
}
