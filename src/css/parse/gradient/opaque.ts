import { channelsOf } from "./repeat.ts";
import { SHOWN_RESOURCE } from "./shared.ts";
import type { GradientStop } from "./shared.ts";

// A gradient over a color, as one gradient: WinUI's Background is one brush.

const MAX_CHANNEL = 255;
const HEX_RADIX = 16;
const CHANNEL_DIGITS = 2;

function hex(channel: number) {
  return Math.round(channel).toString(HEX_RADIX).padStart(CHANNEL_DIGITS, "0").toUpperCase();
}

/** Whether a stop lets what is below it through; a resource's color is taken as opaque. */
export function isClear({ color }: Pick<GradientStop, "color">) {
  const isResource = color.startsWith(SHOWN_RESOURCE);
  return !isResource && (channelsOf(color)[0] ?? MAX_CHANNEL) < MAX_CHANNEL;
}

/** Whether a XAML color has no opacity at all. */
export function isFullyClear(color: string) {
  return channelsOf(color)[0] === 0;
}

/** A XAML color drawn over another one. */
export function colorOver({ color, below }: {
  color: string;
  below: string;
}) {
  const isKept = !isClear({ color });
  if (isKept) {
    return color;
  }

  const [alpha = 0, ...top] = channelsOf(color);
  const [belowAlpha = 0, ...bottom] = channelsOf(below);
  const opacity = alpha / MAX_CHANNEL;
  const belowOpacity = belowAlpha / MAX_CHANNEL * (1 - opacity);
  const total = opacity + belowOpacity;
  const isNothing = total === 0;
  if (isNothing) {
    return color;
  }

  const channels = top.map((channel, i) => (channel * opacity + (bottom[i] ?? 0) * belowOpacity) / total);
  const alphaText = total >= 1 ? "" : hex(total * MAX_CHANNEL);
  return `#${alphaText}${channels.map(hex).join("")}`;
}
