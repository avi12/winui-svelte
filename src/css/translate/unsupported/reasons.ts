import type { UnsupportedArea } from "./area.ts";
import { AT_RULE_REASONS } from "./at-rule-reasons.ts";
import { BACKGROUND_REASONS } from "./background-reasons.ts";
import { FUNCTION_REASONS } from "./function-reasons.ts";
import { LAYOUT_REASONS } from "./layout-reasons.ts";
import { MOTION_REASONS } from "./motion-reasons.ts";
import { PAINT_REASONS } from "./paint-reasons.ts";
import { TEXT_REASONS } from "./text-reasons.ts";

const AREAS: readonly UnsupportedArea[] = [LAYOUT_REASONS, TEXT_REASONS, BACKGROUND_REASONS, PAINT_REASONS, MOTION_REASONS, FUNCTION_REASONS];
const ANY_PROPERTY = "*";

/** Every property with a written reason it has no WinUI meaning, with that reason. */
export function unsupportedReasonEntries() {
  return AREAS.flatMap(({ properties }) => properties.flatMap(({ names, reason }) => names.map(name => [name, reason] as const)));
}

/** What `unsupportedReason` says of a property nobody has written a reason for. */
export const NO_WRITTEN_REASON = "WinUI has no property that corresponds to it";

/** Why a property no group handles has no WinUI meaning. */
export function unsupportedReason(property: string) {
  return unsupportedReasonEntries().find(([name]) => name === property)?.[1] ?? NO_WRITTEN_REASON;
}

/** What to write instead of an at-rule no group handles; empty for one nobody has written it for. */
export function unsupportedAtRuleReason(name: string) {
  return AT_RULE_REASONS.get(name) ?? "";
}

const STARTS_AS_WORD = /^[\w-]/u;

// A word, or a function's name with its parenthesis, never a part of a longer name; a sign (`%`) wherever it stands.
function rangeOf({ value, part }: {
  value: string;
  part: string;
}) {
  const end = part.endsWith("(") ? "" : String.raw`(?![\w(-])`;
  const before = STARTS_AS_WORD.test(part) ? String.raw`(?<![\w-])` : "";
  const start = value.search(new RegExp(`${before}${RegExp.escape(part)}${end}`, "iu"));
  const isAbsent = start === -1;
  return isAbsent ? null : {
    start,
    end: start + part.length
  };
}

/** The part of a value the property refuses with a written reason and its range in the value, or null. */
export function unsupportedValueReason({ property, value }: {
  property: string;
  value: string;
}) {
  const refusals = AREAS.flatMap(area => area.values)
    .filter(({ properties }) => properties.includes(property) || properties.includes(ANY_PROPERTY));
  for (const { values, reason } of refusals) {
    for (const part of values) {
      const range = rangeOf({
        value,
        part
      });
      const isRefused = range !== null;
      if (isRefused) {
        return {
          ...range,
          part: part.endsWith("(") ? `${part})` : part,
          reason
        };
      }
    }
  }

  return null;
}
