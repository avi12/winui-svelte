const TICKS_PER_MILLISECOND = 10_000;

const MILLISECONDS_PER_SECOND = 1000;

const SECONDS_PER_MINUTE = 60;

const MINUTES_PER_HOUR = 60;

const MILLISECONDS_PER_MINUTE = SECONDS_PER_MINUTE * MILLISECONDS_PER_SECOND;

const MILLISECONDS_PER_HOUR = MINUTES_PER_HOUR * MILLISECONDS_PER_MINUTE;

const MILLISECONDS_PER_UNIT = new Map([
  ["ms", 1],
  ["s", MILLISECONDS_PER_SECOND],
  ["m", MILLISECONDS_PER_MINUTE],
  ["h", MILLISECONDS_PER_HOUR]
]);

const DEFAULT_TIME_UNIT = "ms";

const UNIT_PATTERN = /^(-?(?:\d+\.?\d*|\.\d+))\s*(ms|s|m|h)?$/iu;

const CLOCK_SEPARATOR = ":";

const CLOCK_UNITS = [MILLISECONDS_PER_HOUR, MILLISECONDS_PER_MINUTE, MILLISECONDS_PER_SECOND] as const;

const NEGATIVE_SIGN = "-";

const AUTOMATIC_NAMES = new Set(["auto", "automatic"]);

const FOREVER_NAME = "forever";

const COUNT_PATTERN = /^(\d+(?:\.\d+)?)x$/iu;

// WinRT's DateTime counts from 1601-01-01 UTC, JavaScript's Date from 1970.
const EPOCH_OFFSET_MILLISECONDS = 11_644_473_600_000;

function millisecondsOfClock(text: string) {
  const isNegative = text.startsWith(NEGATIVE_SIGN);
  const clock = isNegative ? text.slice(1) : text;
  const parts = clock.split(CLOCK_SEPARATOR).map(Number);
  const hasClockParts = parts.length >= 2 && parts.length <= CLOCK_UNITS.length;
  const isClock = hasClockParts && parts.every(part => Number.isFinite(part));
  if (!isClock) {
    throw new TypeError(`"${text}" is not a time span`);
  }

  let total = 0;
  for (const [iPart, part] of parts.entries()) {
    total += part * (CLOCK_UNITS[iPart] ?? 0);
  }

  return isNegative ? -total : total;
}

function millisecondsOf(text: string) {
  const trimmed = text.trim();
  const match = UNIT_PATTERN.exec(trimmed);
  const hasUnit = match !== null;
  if (!hasUnit) {
    return millisecondsOfClock(trimmed);
  }

  const [, amount = "", unit = DEFAULT_TIME_UNIT] = match;
  return Number(amount) * (MILLISECONDS_PER_UNIT.get(unit.toLowerCase()) ?? 1);
}

/** A time span input as WinRT ticks (100 ns); throws a `TypeError` for text that is not a time span. */
export function timeSpanTicks(input: number | string) {
  const isNumber = typeof input === "number";
  const milliseconds = isNumber ? input : millisecondsOf(input);
  const isMeasure = Number.isFinite(milliseconds);
  if (!isMeasure) {
    throw new TypeError(`${String(input)} is not a time span`);
  }

  return BigInt(Math.round(milliseconds * TICKS_PER_MILLISECOND));
}

/** WinRT ticks as milliseconds, the form a number input takes. */
export function ticksMilliseconds(ticks: bigint) {
  return Number(ticks) / TICKS_PER_MILLISECOND;
}

/** How a duration is measured: by its content, by a time span, or without end. */
export const DurationKind = {
  AUTOMATIC: "automatic",
  TIME_SPAN: "timeSpan",
  FOREVER: "forever"
} as const;

/** A duration kind: one of the `DurationKind` values. */
export type DurationKind = (typeof DurationKind)[keyof typeof DurationKind];

/** A duration input (not WinUI's own value) as its kind and, for a time span, its ticks. */
export function durationParts(input: number | string) {
  const isText = typeof input === "string";
  const name = isText ? input.trim().toLowerCase() : "";
  const isAutomatic = AUTOMATIC_NAMES.has(name);
  if (isAutomatic) {
    return {
      kind: DurationKind.AUTOMATIC,
      ticks: 0n
    };
  }

  const isForever = name === FOREVER_NAME;
  if (isForever) {
    return {
      kind: DurationKind.FOREVER,
      ticks: 0n
    };
  }

  return {
    kind: DurationKind.TIME_SPAN,
    ticks: timeSpanTicks(input)
  };
}

/** How a timeline repeats: a number of times, for a length of time, or without end. */
export const RepeatKind = {
  COUNT: "count",
  DURATION: "duration",
  FOREVER: "forever"
} as const;

/** A repeat kind: one of the `RepeatKind` values. */
export type RepeatKind = (typeof RepeatKind)[keyof typeof RepeatKind];

/** A repeat input (not WinUI's own value) as its kind, its count and, for a length of time, its ticks. */
export function repeatParts(input: number | string) {
  const isCount = typeof input === "number";
  if (isCount) {
    return {
      kind: RepeatKind.COUNT,
      count: input,
      ticks: 0n
    };
  }

  const text = input.trim();
  const isForever = text.toLowerCase() === FOREVER_NAME;
  if (isForever) {
    return {
      kind: RepeatKind.FOREVER,
      count: 0,
      ticks: 0n
    };
  }

  const [, times] = COUNT_PATTERN.exec(text) ?? [];
  const hasTimes = times !== undefined;
  if (hasTimes) {
    return {
      kind: RepeatKind.COUNT,
      count: Number(times),
      ticks: 0n
    };
  }

  return {
    kind: RepeatKind.DURATION,
    count: 0,
    ticks: timeSpanTicks(text)
  };
}

function millisecondsOfDate(input: Date | number | string) {
  const isDate = input instanceof Date;
  if (isDate) {
    return input.getTime();
  }

  const isText = typeof input === "string";
  return isText ? Date.parse(input) : input;
}

/** A date input as WinRT ticks (100 ns since 1601-01-01 UTC); throws a `TypeError` for a date that is not one. */
export function dateTicks(input: Date | number | string) {
  const milliseconds = millisecondsOfDate(input);
  const isMoment = Number.isFinite(milliseconds);
  if (!isMoment) {
    throw new TypeError(`${String(input)} is not a date`);
  }

  return (BigInt(Math.round(milliseconds)) + BigInt(EPOCH_OFFSET_MILLISECONDS)) * BigInt(TICKS_PER_MILLISECOND);
}

/** WinRT ticks since 1601-01-01 UTC as a `Date`, for a date WinUI hands to a handler. */
export function ticksDate(ticks: bigint) {
  return new Date(Number(ticks / BigInt(TICKS_PER_MILLISECOND)) - EPOCH_OFFSET_MILLISECONDS);
}
