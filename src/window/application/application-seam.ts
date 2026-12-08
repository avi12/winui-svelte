// How `runWindow` makes its Application when something else must make it: the
// .NET host, whose metadata provider only the Application can expose. It holds
// no bindings, so an app that replaces nothing pays for nothing.

/** Makes the thread's Application; `onLaunched` runs once its resources can be used. */
export type ApplicationCreator = (onLaunched: () => void) => void;

const seam: {
  creator?: ApplicationCreator;
  isTaken: boolean;
} = {
  isTaken: false
};

/**
 * Has `runWindow` make its Application with `creator`. Returns false, changing
 * nothing, when this thread's Application is already being made or was made.
 */
export function replaceApplicationCreator(creator: ApplicationCreator) {
  if (seam.isTaken) {
    return false;
  }

  seam.creator = creator;
  return true;
}

/** The replacement, if any, for the one who is about to make the Application; later replacements are refused. */
export function takeApplicationCreator() {
  seam.isTaken = true;
  return seam.creator;
}
