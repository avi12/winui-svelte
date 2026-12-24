import { identityOf } from "#src/winrt/native-identity.js";

/** What a form says of one of its fields, or of itself: the facts CSS's form pseudo-classes ask about. */
export interface FieldReport {
  /** Whether the field must be filled in; null for a form, which is neither. */
  readonly isRequired: boolean | null;
  readonly isValid: boolean;
  /** Whether the user has left the field or tried to submit, which is when an answer is judged. */
  readonly isAnswered: boolean;
  /** Whether the value is under the field's `min` or over its `max`; null for a field with neither. */
  readonly isOutOfRange: boolean | null;
}

const reports = new Map<unknown, FieldReport>();
const watchers = new Map<unknown, Set<() => void>>();

/** Records what a form says of a control that is one of its fields; null once it is none. */
export function reportField({ control, report }: {
  control: object;
  report: FieldReport | null;
}) {
  const identity = identityOf(control);
  const isGone = report === null;
  if (isGone) {
    reports.delete(identity);
  } else {
    reports.set(identity, report);
  }

  for (const changed of watchers.get(identity) ?? []) {
    changed();
  }
}

/** What the form last said of a control, or null for one that is no field. */
export function fieldReportOf(control: object) {
  return reports.get(identityOf(control)) ?? null;
}

/** Calls `changed` each time a form says something of the control; returns what stops it. */
export function watchField({ control, changed }: {
  control: object;
  changed: () => void;
}) {
  const identity = identityOf(control);
  const listening = watchers.get(identity) ?? new Set();
  listening.add(changed);
  watchers.set(identity, listening);
  return () => {
    listening.delete(changed);

    const isLast = listening.size === 0;
    if (isLast) {
      watchers.delete(identity);
    }
  };
}
