// The `filter`, `backdrop-filter`, `mix-blend-mode`, `mask` and `mask-image`
// properties of the CSS part, apart from the entry (index.ts) so a window's
// bundle carries them (and Win2D) only when a sheet uses one: the module a
// compiled sheet imports when it has one.

import { visualEffectGroups as groupsWith } from "#src/css/translate/paint/visual-effect-properties.js";
import type { VisualEffects } from "#src/css/parse/paint/visual-effects.js";
import { MaskSourceKind } from "#src/css/parse/paint/mask/mask-schema.js";
import type { SheetPlace } from "#src/css/paint/image-files.js";
import { imageFiles } from "#src/css/decoration/background/background-files.js";
import { nativeVisualHost } from "#src/win2d/hosts/visual-host.js";

// A mask with its image files by the addresses WinUI opens
function withAddresses({ effects, addressOf }: {
  effects: VisualEffects;
  addressOf: (url: string) => string;
}) {
  return effects.mask === null ? effects : {
    ...effects,
    mask: effects.mask.map(layer => layer.source.kind === MaskSourceKind.IMAGE ? {
      ...layer,
      source: {
        ...layer.source,
        url: addressOf(layer.source.url)
      }
    } : layer)
  };
}

/**
 * The groups of the visual effect properties, drawing with Composition and
 * Win2D; `place` is where the sheet that names a mask's file is.
 */
export function visualEffectGroups(place?: SheetPlace) {
  const { addressOf } = imageFiles(place);
  return groupsWith({
    ...nativeVisualHost,
    setEffects({ control, effects }) {
      nativeVisualHost.setEffects({
        control,
        effects: withAddresses({
          effects,
          addressOf
        })
      });
    }
  });
}
