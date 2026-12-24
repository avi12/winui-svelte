import { isCallable } from "#src/ecmascript/values.js";

/** What a call does: what it gives or throws, and what it did to the iterators it was given. */
export interface BuiltInCase {
  readonly name: string;
  /** Makes the call; `trace` makes the iterators whose use is written down. */
  readonly run: (trace: Trace) => unknown;
  readonly gives?: unknown;
  /** The name of the error it throws, in place of `gives`. */
  readonly throws?: string;
  readonly events?: readonly string[];
  /** What the engines do in place of what the specification says; this package's own is then the only one checked. */
  readonly enginesDiffer?: string;
}

/** An iterator that writes down each `next` and `return`. */
export interface TraceOptions {
  readonly name: string;
  readonly values: readonly unknown[];
  /** Whether its `next` throws once the values are used up. */
  readonly isBroken?: boolean;
  /** What its `return` does in place of ending it. */
  readonly onReturn?: () => unknown;
}

/** The iterators of one case, and what became of them. */
export class Trace {
  readonly events: string[] = [];

  iterator({ name, values, isBroken = false, onReturn }: TraceOptions) {
    const { events } = this;
    const left = [...values];
    return Object.setPrototypeOf({
      next() {
        events.push(`${name}.next`);
        const isOver = left.length === 0;
        const isFailing = isOver && isBroken;
        if (isFailing) {
          throw new RangeError(`${name} broke`);
        }

        return {
          value: left.shift(),
          done: isOver
        };
      },
      return() {
        events.push(`${name}.return`);
        return onReturn === undefined ? {} : onReturn();
      }
    }, Iterator.prototype);
  }
}

/** What a case did, in the shape its row says it should. */
export function outcomeOf(run: BuiltInCase["run"]) {
  const trace = new Trace();
  try {
    return {
      gives: run(trace),
      throws: undefined,
      events: trace.events
    };
  } catch (error) {
    return {
      gives: undefined,
      throws: error instanceof Error ? error.name : String(error),
      events: trace.events
    };
  }
}

/** Calls a built-in with what its types would not allow. */
export function called({ method, self, parameters }: {
  readonly method: unknown;
  readonly self: unknown;
  readonly parameters: readonly unknown[];
}) {
  if (!isCallable(method)) {
    throw new Error("there is no such built-in");
  }

  return method.call(self, ...parameters);
}

/** `called`, for a built-in that gives an iterator. */
export function calledForIterator(call: Parameters<typeof called>[0]) {
  const result = called(call);
  if (!(result instanceof Iterator)) {
    throw new Error("the built-in gave no iterator");
  }

  return result;
}
