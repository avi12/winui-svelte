import { type DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";

type FailureClass<Failure extends Error> = abstract new (...parameters: never[]) => Failure;

async function runGuarded<Failure extends Error, T>({ failureClass, work, nameOf }: {
  failureClass: FailureClass<Failure>;
  work: () => Promise<T>;
  nameOf: (failure: Failure) => DomErrorName;
}) {
  try {
    return await work();
  } catch (thrown) {
    const isFailure = thrown instanceof failureClass;
    throw isFailure ? domException({
      name: nameOf(thrown),
      message: thrown.message
    }) : thrown;
  }
}

/** A backend runner whose caller names the `DOMException` for each call. */
export function guardedBy<Failure extends Error>(failureClass: FailureClass<Failure>) {
  return <T>({ work, name }: {
    work: () => Promise<T>;
    name: DomErrorName;
  }) => runGuarded({
    failureClass,
    work,
    nameOf: () => name
  });
}

/** A backend runner whose failure alone decides the `DOMException` name. */
export function guardedByFailure<Failure extends Error>({ failureClass, nameOf }: {
  failureClass: FailureClass<Failure>;
  nameOf: (failure: Failure) => DomErrorName;
}) {
  return <T>(work: () => Promise<T>) => runGuarded({
    failureClass,
    work,
    nameOf
  });
}
