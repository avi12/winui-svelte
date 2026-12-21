import type { Snippet } from "svelte";

// What a generated component links its control to its props with. A prop
// becomes an effect that writes the control's property when it changes; an
// event prop becomes one subscription for the control's life; a bindable
// property also listens to the control and writes the user's change back.

/** Ends a subscription. */
export type Unsubscribe = () => void;

/** Starts listening and returns how to stop. */
export type Subscribe = (handler: () => void) => Unsubscribe;

// A value a prop can hold once `undefined` (the prop was not given) is out:
// what `value !== undefined` narrows to. (`NonNullable<unknown>` is `{}`.)
/** A value that is not `undefined`, as `value !== undefined` narrows it. */
export type Given<Value> = Value & (NonNullable<unknown> | null);

// What a prop's effect writes: a given value that is not a snippet.
/** A value as it was last written to the control. */
export type Written<Value> = Given<Exclude<Value, Snippet>>;

// The props that name a property of the control that takes what they give.
/** A key whose value is written as given. */
export type PlainKey<Props, Target> = {
  [Key in keyof Props & keyof Target]-?: Written<Props[Key]> extends Target[Key] ? Key : never;
}[keyof Props & keyof Target];

/**
 * Whether a prop holds a snippet, which the component renders in a
 * `<property>` element that fills the property, rather than a value.
 */
export function isSnippet(value: unknown): value is Snippet {
  return typeof value === "function";
}

// A prop's value that is written to the control: not a snippet.
/** Whether a prop holds a value rather than a snippet. */
export function isValue<Value>(value: Value): value is Exclude<Value, Snippet> {
  return !isSnippet(value);
}

/** How a bindable property is read from its control and written to it. */
export interface Access<Value> {
  read: () => Value;
  write: (value: Given<Value>) => void;
}
