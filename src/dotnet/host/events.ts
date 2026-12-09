import type { DotnetHost } from "#src/dotnet/host/contract.js";
import { DotnetContractMismatch } from "#src/dotnet/loading/errors.js";
import { reportUiError } from "#src/runtime/ui-errors.js";
import { onTeardown } from "#src/window/host/teardown.js";
import { z } from "zod";

const eventArgumentsSchema = z.record(z.string(), z.union([z.boolean(), z.number(), z.string(), z.null()]));

/** The scalar properties of a .NET event's arguments. */
export type DotnetEventArguments = z.infer<typeof eventArgumentsSchema>;

function parseArguments(json: string) {
  try {
    return eventArgumentsSchema.parse(JSON.parse(json));
  } catch (error) {
    throw new DotnetContractMismatch(`The .NET host sent unreadable event arguments: ${json}`, { cause: error });
  }
}

/**
 * Subscribes to a .NET event of the control at `control`. The subscription ends
 * when the returned function is called, or when the application ends.
 */
export function subscribeDotnetEvent({ host, control, eventName, handler }: {
  readonly host: Pick<DotnetHost, "Subscribe" | "Unsubscribe">;
  readonly control: string;
  readonly eventName: string;
  readonly handler: (eventArguments: DotnetEventArguments) => void;
}) {
  // An exception must not travel back into .NET.
  const token = host.Subscribe(control, eventName, json => {
    try {
      handler(parseArguments(json));
    } catch (error) {
      reportUiError({
        error,
        origin: eventName
      });
    }
  });
  const subscription = { isEnded: false };
  function end() {
    if (subscription.isEnded) {
      return;
    }

    subscription.isEnded = true;
    withdraw();
    host.Unsubscribe(token);
  }

  const withdraw = onTeardown(end);
  return end;
}
