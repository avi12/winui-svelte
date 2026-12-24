// While the renderer changes a control's items or children, the control raises
// the events a user's change would (a ComboBox loses its selection when the
// item it shows is taken out and put back): those are the renderer's own, and
// no component may take them for the user's.

let depth = 0;

/**
 * Runs `action`, a change of a control's items or children by the renderer.
 *
 * @param action - What changes the control's structure.
 */
export function duringStructureSync(action: () => void) {
  depth++;
  try {
    action();
  } finally {
    depth--;
  }
}

/** Whether the renderer is changing a control's items or children now. */
export function isStructureSyncing() {
  return depth > 0;
}

// A new object for each flush, shared by the flushes nested in it.
let currentFlush: object | undefined;

/**
 * Runs `action`, a flush of pending state changes. Until it returns, the
 * renderer's own changes are the only ones a control's collection gets.
 *
 * @param action - What flushes.
 */
export function duringFlush(action: () => void) {
  const outer = currentFlush;
  currentFlush ??= {};
  try {
    action();
  } finally {
    currentFlush = outer;
  }
}

// The run of code that is under way outside a flush: Svelte flushes a change made after an `await` by itself
let currentRun: object | undefined;

/**
 * Which flush is running, a different value for each; outside one, the run of
 * code that is under way, until it returns to the event loop's microtasks.
 */
export function runningFlush() {
  if (currentFlush !== undefined) {
    return currentFlush;
  }

  if (currentRun === undefined) {
    currentRun = {};
    queueMicrotask(() => {
      currentRun = undefined;
    });
  }

  return currentRun;
}
