import type { DragEventHandler } from "./drag-event.ts";
import type { DataTransfer } from "#src/data-transfer/data-transfer.js";
import { DropBinding } from "#src/data-transfer/drag/drop-target/binding.js";
import {
  ALL_OPERATIONS,
  type DropArgs,
  type DropControl,
  type DropEventType,
  type Dropzone
} from "#src/data-transfer/drag/drop-target/types.js";
import { dataPackageOf } from "#src/data-transfer/package/winrt-package.js";

export type { DropArgs, DropControl, Dropzone } from "#src/data-transfer/drag/drop-target/types.js";
export { DropEventType } from "#src/data-transfer/drag/drop-target/types.js";

const bindings = new WeakMap<DropControl, DropBinding>();

function bindingOf(control: DropControl) {
  const existing = bindings.get(control);
  if (existing) {
    return existing;
  }

  const binding = new DropBinding({
    control,
    onEmpty() {
      binding.release();
      bindings.delete(control);
    }
  });
  bindings.set(control, binding);
  return binding;
}

/**
 * Lets a handler hear one drop event of a control, as `ondrop={...}` does on
 * the web; the control then takes drops. A drag is accepted when a
 * `dragenter` or `dragover` handler calls `event.preventDefault()`, or when
 * there is none of the two.
 *
 * @param options - The control, the event and the handler.
 * @returns What removes the handler (the control stops taking drops with the last one).
 */
export function addDropHandler({ control, type, handler }: {
  control: DropControl;
  type: DropEventType;
  handler: DragEventHandler;
}) {
  const binding = bindingOf(control);
  binding.handlers[type].add(handler);
  return () => {
    binding.handlers[type].delete(handler);
    binding.notify();
  };
}

/**
 * Makes a control a drop zone that accepts what `accept` says.
 *
 * @param options - The control and the zone.
 * @returns What removes the zone.
 */
export function addDropzone({ control, zone }: {
  control: DropControl;
  zone: Dropzone;
}) {
  const binding = bindingOf(control);
  binding.zones.add(zone);
  return () => {
    binding.zones.delete(zone);
    binding.notify();
  };
}

/**
 * Drops a data package on a control as if the user had, through the same
 * handlers a real drop reaches, with no input sent: for tests of an app.
 * Resolves when the drop has been read and every handler has run.
 *
 * @param options - A control that is a drop target, and what to drop.
 * @returns The operation the control accepted (`DataPackageOperation` flags; 0 when it refused).
 */
export async function simulateDrop({ control, transfer, allowedOperations = ALL_OPERATIONS }: {
  control: DropControl;
  transfer: DataTransfer;
  allowedOperations?: number;
}) {
  const binding = bindings.get(control);
  if (!binding) {
    throw new Error("the control takes no drops: give it a dropzone or an ondrop handler first");
  }

  const args: DropArgs = {
    acceptedOperation: 0,
    allowedOperations,
    dataView: (await dataPackageOf(transfer)).getView(),
    modifiers: 0,
    dragUIOverride: {
      caption: "",
      isCaptionVisible: false,
      isGlyphVisible: true,
      isContentVisible: true
    },
    handled: false,
    getPosition: () => ({
      x: 0,
      y: 0
    }),
    getDeferral: () => ({
      complete: () => undefined
    })
  };
  binding.over(args);
  await binding.drop(args);
  return args.acceptedOperation;
}
