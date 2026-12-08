import type { OperationProgressEvent } from "./progress-event.ts";
import type { ProgressRegistry } from "./progress-registry.ts";
import { ProgressState } from "./progress-state.ts";

export const HANDLED_EVENTS = ["loadstart", "progress", "load", "error", "abort", "loadend"] as const;

export const FINAL_EVENTS = {
  [ProgressState.COMPLETE]: "load",
  [ProgressState.ERROR]: "error",
  [ProgressState.CANCELED]: "abort"
} as const;

/** The event handlers an operation takes in its options, named as the DOM names `onprogress` and its kin. */
export interface ProgressHandlers {
  readonly onloadstart?: (event: OperationProgressEvent) => void;
  readonly onprogress?: (event: OperationProgressEvent) => void;
  readonly onload?: (event: OperationProgressEvent) => void;
  readonly onerror?: (event: OperationProgressEvent) => void;
  readonly onabort?: (event: OperationProgressEvent) => void;
  readonly onloadend?: (event: OperationProgressEvent) => void;
}

/** What `ProgressOperation` takes. */
export interface ProgressOperationOptions extends ProgressHandlers {
  /** What the operation is, for a tray line or a window: a file name, "Copying". */
  readonly label?: string;

  /**
   * A name to scope by: `registry.where("sync")`, `<TaskbarProgress group="sync" />`
   * and `<TrayMenuProgress group="sync" />` show only the operations of that group.
   */
  readonly group?: string;

  /** The whole size, when known up front; `update` can set it later. */
  readonly total?: number;

  /** Aborting it cancels the operation, as it cancels a `fetch`. */
  readonly signal?: AbortSignal;

  /**
   * Where the operation lists itself so that `<TaskbarProgress />` and the
   * tray lines see it: the app-wide registry by default, `false` for none.
   */
  readonly registry?: ProgressRegistry | false;
}

/** What `ProgressBar` takes to show an operation. */
export interface ProgressBarValues {
  readonly value: number;
  readonly maximum: 1;
  readonly isIndeterminate: boolean;
  readonly showPaused: boolean;
  readonly showError: boolean;
}

/** Marks the event handled, so WinUI does nothing of its own with it. */
export function markHandled() {
  // Attached to the result so that an operation nobody awaits raises no unhandled rejection
}
