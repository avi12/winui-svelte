import { type DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";

/** A backend runner that turns the backend's own failure into a DOMException. */
export function guardedBy(failureClass: abstract new (...parameters: never[]) => Error) {
  return async <T>({ work, name }: {
    work: () => Promise<T>;
    name: DomErrorName;
  }) => {
    try {
      return await work();
    } catch (thrown) {
      const isFailure = thrown instanceof failureClass;
      throw isFailure ? domException({
        name,
        message: thrown.message
      }) : thrown;
    }
  };
}
