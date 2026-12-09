import { dateTicks, DurationKind, durationParts, RepeatKind, repeatParts, ticksDate, ticksMilliseconds, timeSpanTicks } from "#src/components/values/values.js";
import { DurationType, IReference_DateTime, IReference_TimeSpan, PropertyValue, RepeatBehaviorType } from "#src/components/generated/bindings.js";
import type { DateInput, DateTimeValue, DurationInput, KeyTimeInput, RepeatBehaviorInput, TimeSpanInput, TimeSpanValue } from "#src/components/values/values.js";
import { nativeMember } from "./members.ts";
import type { NullableDateInput, NullableTimeSpanInput } from "./input-types.ts";

function durationTypes() {
  return new Map<DurationKind, DurationType>([
    [DurationKind.AUTOMATIC, DurationType.Automatic],
    [DurationKind.TIME_SPAN, DurationType.TimeSpan],
    [DurationKind.FOREVER, DurationType.Forever]
  ]);
}

function repeatBehaviorTypes() {
  return new Map<RepeatKind, RepeatBehaviorType>([
    [RepeatKind.COUNT, RepeatBehaviorType.Count],
    [RepeatKind.DURATION, RepeatBehaviorType.Duration],
    [RepeatKind.FOREVER, RepeatBehaviorType.Forever]
  ]);
}

/** A time span prop as the bindings' `TimeSpan`; throws a `TypeError` for text that is not one. */
export function timeSpanOf(input: TimeSpanInput) {
  const isValue = typeof input === "object";
  if (isValue) {
    return input;
  }

  return { duration: timeSpanTicks(input) };
}

/** A time span prop read back as milliseconds. */
export function timeSpanInputOf(value: TimeSpanValue) {
  return ticksMilliseconds(value.duration);
}

/** A duration prop as the bindings' `Duration`. */
export function durationOf(input: DurationInput) {
  const isValue = typeof input === "object";
  if (isValue) {
    return input;
  }

  const { kind, ticks } = durationParts(input);
  return {
    timeSpan: {
      duration: ticks
    },
    type: nativeMember({
      table: durationTypes(),
      key: kind
    })
  };
}

/** A key time prop as the bindings' `KeyTime`. */
export function keyTimeOf(input: KeyTimeInput) {
  const isValue = typeof input === "object";
  if (isValue) {
    return input;
  }

  return {
    timeSpan: {
      duration: timeSpanTicks(input)
    }
  };
}

/** A repeat behavior prop as the bindings' `RepeatBehavior`. */
export function repeatBehaviorOf(input: RepeatBehaviorInput) {
  const isValue = typeof input === "object";
  if (isValue) {
    return input;
  }

  const { kind, count, ticks } = repeatParts(input);
  return {
    count,
    duration: {
      duration: ticks
    },
    type: nativeMember({
      table: repeatBehaviorTypes(),
      key: kind
    })
  };
}

/** A date prop as the bindings' `DateTime`; throws a `TypeError` for text that is not a date. */
export function dateTimeOf(input: DateInput) {
  const isValue = typeof input === "object" && "universalTime" in input;
  if (isValue) {
    return input;
  }

  return { universalTime: dateTicks(input) };
}

/** A date prop read back as a `Date`. */
export function dateInputOf(value: DateTimeValue) {
  return ticksDate(value.universalTime);
}

/** A nullable time span prop takes a boxed value. */
export function nullableTimeSpanOf(input: NullableTimeSpanInput) {
  const isUnset = input === null;
  return isUnset ? null : IReference_TimeSpan.from(PropertyValue.createTimeSpan(timeSpanOf(input)));
}

/** A nullable time span prop read back as milliseconds, or null. */
export function nullableTimeSpanInputOf(value: TimeSpanValue | null) {
  const isUnset = value === null;
  return isUnset ? null : timeSpanInputOf(value);
}

/** A nullable date prop takes a boxed value. */
export function nullableDateTimeOf(input: NullableDateInput) {
  const isUnset = input === null;
  return isUnset ? null : IReference_DateTime.from(PropertyValue.createDateTime(dateTimeOf(input)));
}

/** A nullable date prop read back as a `Date`, or null. */
export function nullableDateInputOf(value: DateTimeValue | null) {
  const isUnset = value === null;
  return isUnset ? null : dateInputOf(value);
}
