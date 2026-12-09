import type { DotnetEventArguments } from "#src/dotnet/host/events.js";
import type { DotnetValue } from "#src/dotnet/loading/libraries.js";

/** A property value of a generated component: `undefined` leaves it alone, `null` clears it. */
export type DotnetPropertyValue<TElement> = DotnetValue | TElement | undefined;

/** The handlers of a generated component, by .NET event name. */
export type DotnetEventHandlers = Readonly<Record<string, ((eventArguments: DotnetEventArguments) => void) | undefined>>;

interface BindableControl<TElement> {
  setProperty(options: {
    readonly property: string;
    readonly value: DotnetValue;
  }): void;
  setElement(options: {
    readonly property: string;
    readonly child: TElement;
  }): void;
  subscribe(options: {
    readonly eventName: string;
    readonly handler: (eventArguments: DotnetEventArguments) => void;
  }): () => void;
}

function isScalar(value: unknown): value is DotnetValue {
  return value === null || typeof value !== "object";
}

/** Keeps a control in step with a component's properties and handlers, sending only what changed. */
export function bindDotnetControl<TElement>(control: BindableControl<TElement>) {
  const sent = new Map<string, DotnetPropertyValue<TElement>>();
  const subscriptions = new Map<string, () => void>();
  let handlers: DotnetEventHandlers = {};

  return {
    applyProperties(properties: Readonly<Record<string, DotnetPropertyValue<TElement>>>) {
      for (const [property, value] of Object.entries(properties)) {
        const isUnchanged = value === undefined || (sent.has(property) && Object.is(sent.get(property), value));
        if (isUnchanged) {
          continue;
        }

        if (isScalar(value)) {
          control.setProperty({
            property,
            value
          });
        } else {
          control.setElement({
            property,
            child: value
          });
        }

        sent.set(property, value);
      }
    },
    // A changed handler needs no new subscription: the latest is looked up when the event arrives.
    applyEvents(events: DotnetEventHandlers) {
      handlers = events;
      for (const [eventName, handler] of Object.entries(events)) {
        const end = subscriptions.get(eventName);
        const isNew = handler !== undefined && end === undefined;
        const isGone = handler === undefined && end !== undefined;
        if (isNew) {
          subscriptions.set(
            eventName, control.subscribe({
            eventName,
            handler: eventArguments => handlers[eventName]?.(eventArguments)
          })
          );
        } else if (isGone) {
          end();
          subscriptions.delete(eventName);
        }
      }
    },
    dispose() {
      for (const end of subscriptions.values()) {
        end();
      }

      subscriptions.clear();
    }
  };
}
