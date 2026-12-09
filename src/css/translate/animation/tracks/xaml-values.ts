

const MILLISECONDS_PER_SECOND = 1000;

const SECONDS_PER_MINUTE = 60;

const MINUTES_PER_HOUR = 60;

const PAD = 2;

const MILLISECOND_DIGITS = 3;

const SPLINE_DIGITS = 4;

const ARGB_LENGTH = 9;

const CHANNELS = 4;

const HEX_RADIX = 16;

function pad(amount: number) {
  return String(amount).padStart(PAD, "0");
}

/** A TimeSpan as XAML spells it: `h:mm:ss.fff`, with a sign when negative. */
export function timeSpan(milliseconds: number) {
  const sign = milliseconds < 0 ? "-" : "";
  const total = Math.round(Math.abs(milliseconds));
  const fraction = String(total % MILLISECONDS_PER_SECOND).padStart(MILLISECOND_DIGITS, "0");
  const seconds = Math.floor(total / MILLISECONDS_PER_SECOND);
  const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  return `${sign}${hours}:${pad(minutes % MINUTES_PER_HOUR)}:${pad(seconds % SECONDS_PER_MINUTE)}.${fraction}`;
}

function channelAt({ color, i }: {
  color: string;
  i: number;
}) {
  return Number.parseInt(color.slice(1 + i * PAD, 1 + (i + 1) * PAD), HEX_RADIX);
}

// A, R, G, B of `#RRGGBB` or `#AARRGGBB`.
function argb(color: string) {
  const full = color.length === ARGB_LENGTH ? color : `#FF${color.slice(1)}`;
  return Array.from({ length: CHANNELS }, (_, i) => channelAt({
    color: full,
    i
  }));
}

function colorText(channels: number[]) {
  const digits = channels.map(channel => Math.round(channel).toString(HEX_RADIX).toUpperCase().padStart(PAD, "0"));
  return `#${digits.join("")}`;
}

/** A number rounded for XAML. */
export function roundedText(value: number) {
  return String(Number(value.toFixed(SPLINE_DIGITS)));
}

/** The XAML text of a key frame value. */
export function valueText({ value, kind }: {
  value: number | string;
  kind: string;
}) {
  const isObject = kind === OBJECT_KEYFRAME;
  if (isObject) {
    return String(value);
  }

  return typeof value === "number" ? roundedText(value) : colorText(argb(value));
}

/** The value `fraction` of the way from `from` to `to`; colors mix channel by channel. */
export function mix({ from, to, fraction }: {
  from: number | string;
  to: number | string;
  fraction: number;
}) {
  const isNumeric = typeof from === "number" && typeof to === "number";
  if (isNumeric) {
    return from + (to - from) * fraction;
  }

  const target = argb(String(to));
  return colorText(argb(String(from)).map((channel, i) => channel + ((target[i] ?? channel) - channel) * fraction));
}


export const OBJECT_KEYFRAME = "Object";
