import type { DragControl } from "#src/data-transfer/drag/drag-source.js";
import type { DropArgs, DropControl } from "#src/data-transfer/drag/drop-target.js";
import { DataPackageOperation } from "#winui/windows/application-model/data-transfer/DataPackageOperation";
import type { DataPackageView } from "#winui/windows/application-model/data-transfer/DataPackageView";

type Callback = (sender: unknown, args: unknown) => void;

/**
 *
 */
export class FakeControl implements DropControl, DragControl {
  allowDrop = false;
  canDrag = false;
  readonly xamlRoot = null;
  readonly callbacks = new Map<string, Callback>();
  stopped: string[] = [];

  private listen(name: string) {
    return (callback: Callback) => {
      this.callbacks.set(name, callback);
      return () => {
        this.callbacks.delete(name);
        this.stopped.push(name);
      };
    };
  }

  onDragEnter = this.listen("enter");
  onDragOver = this.listen("over");
  onDragLeave = this.listen("leave");
  onDrop = this.listen("drop");
  onDragStarting = this.listen("starting");
  onDropCompleted = this.listen("completed");

  raise({ name, args }: {
    name: string;
    args: unknown;
  }) {
    this.callbacks.get(name)?.(this, args);
  }
}

// The sealed WinRT class stood in for by the two members the target reads before the drop.
function fakeView() {
  const view = {
    contains: (format: string) => format === "Text",
    availableFormats: null
  };
  return view as unknown as DataPackageView;
}

/**
 *
 */
export class FakeArgs implements DropArgs {
  acceptedOperation: number = DataPackageOperation.None;
  handled = false;
  isCompleted = false;
  readonly dataView: DataPackageView;
  readonly modifiers = 2;
  readonly dragUIOverride = {
    caption: "",
    isCaptionVisible: false,
    isGlyphVisible: true,
    isContentVisible: true
  };
  readonly allowedOperations: number;

  constructor(allowedOperations = DataPackageOperation.Copy | DataPackageOperation.Move) {
    this.allowedOperations = allowedOperations;
    this.dataView = fakeView();
  }

  getPosition() {
    return {
      x: 12,
      y: 34
    };
  }

  getDeferral() {
    return {
      complete: () => {
        this.isCompleted = true;
      }
    };
  }
}
