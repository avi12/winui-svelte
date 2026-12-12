import { Destination } from "winui-svelte-ide/convert/attribute-rewriter.ts";
import { Theme } from "winui-svelte-ide/css/css-media.ts";
import { z } from "zod";

import { PreviewSwitch } from "#src/settings/preview-switch.ts";

export const MediaDefault = {
  WIDTH: 1024,
  HEIGHT: 768,
  MAX_PIXELS: 20_000
} as const;

/** The plugin's settings, every one with the default the Kotlin plugin had. */
export const settingsSchema = z.object({
  destination: z.enum(Destination).default(Destination.STYLE_BLOCK),
  isResourceHintsEnabled: z.boolean().default(true),
  disabledPreviews: z.array(z.enum(PreviewSwitch)).default([]),
  isRemotePicturesEnabled: z.boolean().default(true),
  mediaTheme: z.enum(Theme).default(Theme.DARK),
  isMediaReducedMotion: z.boolean().default(false),
  mediaWidth: z.number().int().min(1).max(MediaDefault.MAX_PIXELS).default(MediaDefault.WIDTH),
  mediaHeight: z.number().int().min(1).max(MediaDefault.MAX_PIXELS).default(MediaDefault.HEIGHT)
});

export type WinuiSettings = z.infer<typeof settingsSchema>;
