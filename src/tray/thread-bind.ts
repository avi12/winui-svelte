/** One parameter as the flat binder takes it. */
interface BoundParameter {
  readonly type: string;
  readonly direction: string;
  readonly nullable: boolean;
}

/** A bound function. What it takes and gives are the thread's own dynwinrt values. */
interface BoundCall {
  invoke(values: readonly unknown[]): { readonly returnValue: unknown };
}

/**
 * The user32 binder of a tray's threads. Each thread's source is stringified, so this goes into it as
 * text and uses nothing outside its own body.
 */
export function createThreadBinder(unsafe: {
  bind(options: {
    dll: string;
    entryPoint: string;
    parameters: BoundParameter[];
    returnType: string;
  }): BoundCall;
}) {
  return ({ entryPoint, parameters, returnType }: {
    entryPoint: string;
    parameters: string[];
    returnType: string;
  }) => unsafe.bind({
    dll: "user32.dll",
    entryPoint,
    parameters: parameters.map(type => ({
      type,
      direction: "in",
      nullable: type === "pointer"
    })),
    returnType
  });
}
