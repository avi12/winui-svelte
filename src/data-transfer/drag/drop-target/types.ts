import { allowedOperationsOf } from "#src/data-transfer/drag/drag-effects.js";
import type { DragEvent, DragEventHandler, DragFeedback, Position } from "#src/data-transfer/drag/drag-event.js";
import type { WindowControl } from "#src/data-transfer/drag/window-drop.js";
import { type Accept, DataKind } from "#src/data-transfer/package/accept.js";
import type { PackageSource } from "#src/data-transfer/package/package-io.js";
import { projectAs } from "#winui/lifetime";
import { DragEventArgs } from "#winui/microsoft/ui/xaml/DragEventArgs";
import type { DataPackageView } from "#winui/windows/application-model/data-transfer/DataPackageView";

/** The drop events of the web. */
export const DropEventType = {
  dragenter: "dragenter",
  dragover: "dragover",
  dragleave: "dragleave",
  drop: "drop"
} as const;

/** One of `DropEventType`'s values. */
export type DropEventType = (typeof DropEventType)[keyof typeof DropEventType];

/** The part of WinUI's `DragEventArgs` the target uses. */
export interface DropArgs {
  acceptedOperation: number;
  readonly allowedOperations: number;
  /** What a WinUI drag carries; absent for a drag from another app, which brings `source`. */
  readonly dataView?: DataPackageView;
  /** What a drag from another app (OLE) carries, in the shape of a package view. */
  readonly source?: PackageSource;
  readonly modifiers: number;
  readonly dragUIOverride: DragFeedback;
  handled: boolean;
  /** The drop target a leaving drag goes to, when the caller knows it; else it is looked up under the pointer. */
  readonly destination?: object | null;
  getPosition(relativeTo: object): Position;
  getDeferral(): {
    complete(): void;
  };
}

/** The part of a WinUI control a drop target needs. */
export interface DropControl extends WindowControl {
  allowDrop: boolean;
  onDragEnter(callback: (sender: unknown, args: unknown) => void): () => void;
  onDragOver(callback: (sender: unknown, args: unknown) => void): () => void;
  onDragLeave(callback: (sender: unknown, args: unknown) => void): () => void;
  onDrop(callback: (sender: unknown, args: unknown) => void): () => void;
}

/** What a drop zone is told to accept and to tell. */
export interface Dropzone {
  /** Which drags are accepted; the cursor shows the forbidden sign for the others. */
  accept?: Accept;

  /** Accept one file at most; the others are passed to `onReject`. Default false. */
  isSingle?: boolean;

  /** Custom format ids to read as text on the drop (they come in `dataTransfer.getData`). */
  formats?: readonly string[];

  /** Told when a drag enters (true) or leaves or drops (false): the hook for a highlight. */
  onDragStateChange?: (isOver: boolean) => void;

  /** Told the files and folders `accept` and `isSingle` left out. */
  onReject?: (event: DragEvent) => void;

  /** Reads the source of a drop; for tests with fakes. Default: the real package view. */
  sourceOf?: (view: DataPackageView) => PackageSource;
}

/**
 * The listeners of a binding, by event type.
 *
 */
export interface Handlers {
  dragenter: Set<DragEventHandler>;
  dragover: Set<DragEventHandler>;
  dragleave: Set<DragEventHandler>;
  drop: Set<DragEventHandler>;
}

export const ALL_KINDS = Object.values(DataKind);

export const ALL_OPERATIONS = allowedOperationsOf("all");

/**
 * Whether a value is drop event arguments.
 *
 */
export function isDropArgs(value: unknown): value is DropArgs {
  const isObject = typeof value === "object" && value !== null;
  return isObject && ("dataView" in value || "source" in value) && "getDeferral" in value;
}

// WinUI hands its own drag events (a drag from a WinRT source such as Explorer's address bar) over as raw values.
/**
 * The drop arguments seen through the projection.
 *
 */
export function projectedArgs(args: unknown) {
  return isDropArgs(args) ? args : projectAs(args, DragEventArgs);
}

/**
 * Reports an error thrown by a drop handler.
 *
 */
export function reportError(error: unknown) {
  queueMicrotask(() => {
    throw error;
  });
}

/**
 * The point of a drag relative to a control.
 *
 */
export function pointRelativeTo({ args, target }: {
  args: DropArgs;
  target: object;
}) {
  const { x, y } = args.getPosition(target);
  return {
    x,
    y
  };
}

// The control the drag is over, or has just left for another target: where the
// next `dragenter` comes from. WinUI raises the leave before that enter.
export let dragOrigin: DropControl | null = null;

/** Replaces this module's `dragOrigin`. */
export function setDragOrigin(value: DropControl | null) {
  dragOrigin = value;
}
