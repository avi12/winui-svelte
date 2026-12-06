/** The sizes a widget is shown in. */
export const WidgetSize = {
  SMALL: "small",
  MEDIUM: "medium",
  LARGE: "large"
} as const;
/** One of `WidgetSize`. */
export type WidgetSize = (typeof WidgetSize)[keyof typeof WidgetSize];

/** What the Widgets Board tells a provider. */
export const WidgetRequestKind = {
  CREATE: "create",
  CONTEXT: "context",
  ACTIVATE: "activate",
  DELETE: "delete",
  ACTION: "action",
  DEACTIVATE: "deactivate",
  CUSTOMIZE: "customize",
  ANALYTICS: "analytics",
  ERROR: "error",
  MESSAGE: "message"
} as const;

/** A widget was pinned, resized or came into view. */
export interface WidgetShown {
  readonly kind: typeof WidgetRequestKind.CREATE | typeof WidgetRequestKind.CONTEXT | typeof WidgetRequestKind.ACTIVATE;
  readonly widgetId: string;
  readonly definitionId: string;
  readonly size: WidgetSize;
}

/** The user unpinned a widget. */
export interface WidgetDeleted {
  readonly kind: typeof WidgetRequestKind.DELETE;
  readonly widgetId: string;
  readonly customState: string;
}

/** The user chose an action of a widget's card. */
export interface WidgetAction {
  readonly kind: typeof WidgetRequestKind.ACTION;
  readonly widgetId: string;
  readonly definitionId: string;
  readonly verb: string;
  readonly data: string;
  readonly customState: string;
}

/** A widget went out of view. */
export interface WidgetDeactivated {
  readonly kind: typeof WidgetRequestKind.DEACTIVATE;
  readonly widgetId: string;
}

/** What identifies a widget and how it is shown. */
interface WidgetPlacement {
  readonly widgetId: string;
  readonly definitionId: string;
  readonly size: WidgetSize;
}

/** The user chose "Customize widget"; only definitions with `isCustomizable` offer it. */
export interface WidgetCustomization extends WidgetPlacement {
  readonly kind: typeof WidgetRequestKind.CUSTOMIZE;
  readonly customState: string;
}

/** The board reported how a widget was used. */
export interface WidgetAnalytics extends WidgetPlacement {
  readonly kind: typeof WidgetRequestKind.ANALYTICS;
  readonly analyticsJson: string;
}

/** The board could not show what a widget published. */
export interface WidgetError extends WidgetPlacement {
  readonly kind: typeof WidgetRequestKind.ERROR;
  readonly errorJson: string;
}

/** The page of a web widget posted a message. */
export interface WidgetMessage extends WidgetPlacement {
  readonly kind: typeof WidgetRequestKind.MESSAGE;
  readonly message: string;
}

/** One request of the shell server about a widget. */
export type WidgetRequest =
  | WidgetShown
  | WidgetDeleted
  | WidgetAction
  | WidgetDeactivated
  | WidgetCustomization
  | WidgetAnalytics
  | WidgetError
  | WidgetMessage;

const ESCAPE_PATTERN = /\\([\\nrt])/gu;
const escapedCharacters = new Map([["\\", "\\"], ["t", "\t"], ["r", "\r"], ["n", "\n"]]);

function unescapeField(field: string) {
  return field.replaceAll(ESCAPE_PATTERN, (match, code: string) => escapedCharacters.get(code) ?? match);
}

function parsePlacement<T extends WidgetRequest["kind"]>({ kind, fields }: {
  kind: T;
  fields: readonly string[];
}) {
  const [widgetId, definitionId, sizeName] = fields;
  const size = Object.values(WidgetSize).find(value => value === sizeName);
  const isMalformed = widgetId === undefined || definitionId === undefined || size === undefined;
  if (isMalformed) {
    throw new Error(`malformed widget request: ${kind}`);
  }

  return {
    kind,
    widgetId,
    definitionId,
    size
  };
}

// The string that follows a placement's three fields
function detailOf({ kind, fields }: {
  kind: string;
  fields: readonly string[];
}) {
  const detail = fields[3];
  if (detail === undefined) {
    throw new Error(`malformed widget request: ${kind}`);
  }

  return detail;
}

/**
 * Reads the tab-separated fields of a request line, undoing their escapes.
 *
 * @param line - The request's fields, the kind first.
 * @returns The request.
 * @throws {Error} When the kind is unknown or a field is missing.
 */
export function parseWidgetRequest(line: readonly string[]) {
  const [kind, ...fields] = line.map(unescapeField);
  const [widgetId, second, third, fourth, fifth] = fields;
  const malformed = new Error(`malformed widget request: ${kind}`);
  if (widgetId === undefined) {
    throw malformed;
  }

  switch (kind) {
    case WidgetRequestKind.CREATE:
    case WidgetRequestKind.CONTEXT:
    case WidgetRequestKind.ACTIVATE: {
      return parsePlacement({
        kind,
        fields
      });
    }
    case WidgetRequestKind.CUSTOMIZE: {
      return {
        ...parsePlacement({
          kind,
          fields
        }),
        customState: detailOf({
          kind,
          fields
        })
      };
    }
    case WidgetRequestKind.ANALYTICS: {
      return {
        ...parsePlacement({
          kind,
          fields
        }),
        analyticsJson: detailOf({
          kind,
          fields
        })
      };
    }
    case WidgetRequestKind.ERROR: {
      return {
        ...parsePlacement({
          kind,
          fields
        }),
        errorJson: detailOf({
          kind,
          fields
        })
      };
    }
    case WidgetRequestKind.MESSAGE: {
      return {
        ...parsePlacement({
          kind,
          fields
        }),
        message: detailOf({
          kind,
          fields
        })
      };
    }
    case WidgetRequestKind.DELETE: {
      if (second === undefined) {
        throw malformed;
      }

      return {
        kind,
        widgetId,
        customState: second
      };
    }
    case WidgetRequestKind.ACTION: {
      const isShort = second === undefined || third === undefined || fourth === undefined || fifth === undefined;
      if (isShort) {
        throw malformed;
      }

      return {
        kind,
        widgetId,
        definitionId: second,
        verb: third,
        data: fourth,
        customState: fifth
      };
    }
    case WidgetRequestKind.DEACTIVATE: {
      return {
        kind,
        widgetId
      };
    }
    default: {
      throw malformed;
    }
  }
}
