import { DataTransfer } from "#src/data-transfer/data-transfer.js";
import {
  DropEffect,
  type DropEffectName,
  effectAllowedOf,
  effectOf,
  grantedOperationOf
} from "#src/data-transfer/drag/drag-effects.js";
import { DragEvent } from "#src/data-transfer/drag/drag-event.js";
import {
  ALL_KINDS,
  dragOrigin,
  type DropArgs,
  type DropControl,
  DropEventType,
  type Dropzone,
  type Handlers,
  isDropArgs,
  pointRelativeTo,
  projectedArgs,
  setDragOrigin
} from "#src/data-transfer/drag/drop-target/types.js";
import { controlUnder, joinWindow } from "#src/data-transfer/drag/window-drop.js";
import { isFileAccepted, isKindAccepted } from "#src/data-transfer/package/accept.js";
import { type PackageSource, previewOf, snapshotOf } from "#src/data-transfer/package/package-io.js";
import { sourceOf } from "#src/data-transfer/package/winrt-package.js";
import { rethrowLater } from "#src/runtime/rethrow-later.js";

/**
 * The drop handlers bound to one control.
 *
 */
export class DropBinding {
  readonly handlers: Handlers = {
    dragenter: new Set(),
    dragover: new Set(),
    dragleave: new Set(),
    drop: new Set()
  };
  readonly zones = new Set<Dropzone>();
  private lastEffect: DropEffectName = DropEffect.none;
  private isOver = false;
  private readonly control: DropControl;
  private readonly stops: (() => void)[];
  private readonly onEmpty: () => void;
  private readonly leaveWindow: () => void;

  constructor({ control, onEmpty }: {
    control: DropControl;
    onEmpty: () => void;
  }) {
    this.control = control;
    this.onEmpty = onEmpty;
    control.allowDrop = true;
    this.leaveWindow = joinWindow({
      control,
      zone: this
    });
    this.stops = [
      control.onDragEnter((_sender, args) => this.onOver({
        args: projectedArgs(args),
        type: DropEventType.dragenter
      })),
      control.onDragOver((_sender, args) => this.onOver({
        args: projectedArgs(args),
        type: DropEventType.dragover
      })),
      control.onDragLeave((_sender, args) => this.leave(projectedArgs(args))),
      control.onDrop((_sender, args) => {
        this.drop(projectedArgs(args)).catch(rethrowLater);
      })
    ];
  }

  get isEmpty() {
    const hasHandlers = Object.values(this.handlers).some(set => set.size > 0);
    return !hasHandlers && this.zones.size === 0;
  }

  release() {
    this.leaveWindow();
    const isOrigin = dragOrigin === this.control;
    if (isOrigin) {
      setDragOrigin(null);
    }

    for (const stop of this.stops) {
      stop();
    }

    this.control.allowDrop = false;
  }

  notify() {
    if (this.isEmpty) {
      this.onEmpty();
    }
  }

  private setOver(isOver: boolean) {
    const isChanged = this.isOver !== isOver;
    if (!isChanged) {
      return;
    }

    this.isOver = isOver;
    for (const zone of this.zones) {
      zone.onDragStateChange?.(isOver);
    }
  }

  private destinationOf(args: DropArgs) {
    if (args.destination !== undefined) {
      return args.destination;
    }

    const content = this.control.xamlRoot?.content;
    return content ? controlUnder({
      control: this.control,
      local: args.getPosition(content)
    }) : null;
  }

  private makeEvent({ type, args, transfer, relatedTarget = null }: {
    type: DropEventType;
    args: DropArgs;
    transfer: DataTransfer;
    relatedTarget?: object | null;
  }) {
    const root = this.control.xamlRoot?.content ?? this.control;
    return new DragEvent({
      type,
      target: this.control,
      relatedTarget,
      dataTransfer: transfer,
      client: pointRelativeTo({
        args,
        target: root
      }),
      offset: pointRelativeTo({
        args,
        target: this.control
      }),
      modifiers: args.modifiers,
      feedback: args.dragUIOverride
    });
  }

  private sourceFor(args: DropArgs) {
    const { dataView, source } = args;
    if (source) {
      return source;
    }

    if (!dataView) {
      throw new Error("a drop carries neither a package view nor a source");
    }

    for (const zone of this.zones) {
      if (zone.sourceOf) {
        return zone.sourceOf(dataView);
      }
    }

    return sourceOf(dataView);
  }

  // A drag inside the app (a ListView reordering its rows) carries no data: the
  // control it is over answers it, and a zone around that control must not
  // overwrite the answer, highlight or tell its handlers.
  private carriesData(source: PackageSource) {
    return ALL_KINDS.some(kind => source.has(kind)) || source.formats().length > 0;
  }

  // The kinds the data holds are all a drag can be judged by; the files' names come with the drop.
  private isDragAccepted(source: PackageSource) {
    if (!this.carriesData(source)) {
      return false;
    }

    const kinds = ALL_KINDS.filter(kind => source.has(kind));

    const hasZones = this.zones.size > 0;
    if (!hasZones) {
      return true;
    }

    return [...this.zones].some(zone => kinds.some(kind => isKindAccepted({
      accept: zone.accept,
      kind
    })));
  }

  enter(args: unknown) {
    this.onOver({
      args,
      type: DropEventType.dragenter
    });
  }

  over(args: unknown) {
    this.onOver({
      args,
      type: DropEventType.dragover
    });
  }

  private onOver({ args, type }: {
    args: unknown;
    type: DropEventType;
  }) {
    if (!isDropArgs(args)) {
      return;
    }

    const source = this.sourceFor(args);
    if (!this.carriesData(source)) {
      return;
    }

    const transfer = previewOf(source);
    transfer.effectAllowed = effectAllowedOf(args.allowedOperations);
    transfer.dropEffect = effectOf(args.allowedOperations);
    const isEntering = type === DropEventType.dragenter;
    const isFromElsewhere = isEntering && dragOrigin !== this.control;
    const event = this.makeEvent({
      type,
      args,
      transfer,
      relatedTarget: isFromElsewhere ? dragOrigin : null
    });
    if (isEntering) {
      setDragOrigin(this.control);
      this.setOver(true);
    }

    void this.dispatch({
      type,
      event
    });
    const hasExplicitHandler = this.handlers.dragenter.size + this.handlers.dragover.size > 0;
    const hasZones = this.zones.size > 0;
    const isAcceptedByPage = event.defaultPrevented || !hasExplicitHandler || hasZones;
    const isAccepted = this.isDragAccepted(source) && isAcceptedByPage;
    this.lastEffect = transfer.dropEffect;
    args.acceptedOperation = isAccepted ? grantedOperationOf({
      effect: this.lastEffect,
      allowed: args.allowedOperations
    }) : 0;
    args.handled = isAccepted || hasZones;
  }

  leave(args: unknown) {
    this.setOver(false);

    if (!isDropArgs(args)) {
      return;
    }

    const source = this.sourceFor(args);
    if (!this.carriesData(source)) {
      return;
    }

    const transfer = previewOf(source);
    const destination = this.destinationOf(args);
    const isGone = destination === null && dragOrigin === this.control;
    if (isGone) {
      setDragOrigin(null);
    }

    void this.dispatch({
      type: DropEventType.dragleave,
      event: this.makeEvent({
        type: DropEventType.dragleave,
        args,
        transfer,
        relatedTarget: destination
      })
    });
  }

  async drop(args: unknown) {
    this.setOver(false);
    setDragOrigin(null);

    if (!isDropArgs(args)) {
      return;
    }

    const deferral = args.getDeferral();
    try {
      const source = this.sourceFor(args);
      if (!this.carriesData(source)) {
        return;
      }

      const customFormats = [...this.zones].flatMap(zone => zone.formats ?? []);
      const snapshot = await snapshotOf({
        source,
        customFormats
      });
      const { files, rejected } = this.filter(snapshot.files);
      const transfer = new DataTransfer({
        ...snapshot,
        files
      });
      transfer.effectAllowed = effectAllowedOf(args.allowedOperations);
      transfer.dropEffect = this.lastEffect;
      const event = this.makeEvent({
        type: DropEventType.drop,
        args,
        transfer
      });
      await this.dispatch({
        type: DropEventType.drop,
        event
      });
      this.reject({
        rejected,
        args,
        transfer
      });
      args.acceptedOperation = grantedOperationOf({
        effect: transfer.dropEffect,
        allowed: args.allowedOperations
      });
      args.handled = true;
    } finally {
      deferral.complete();
    }
  }

  private filter(dropped: readonly DataTransfer["files"][number][]) {
    const hasZones = this.zones.size > 0;
    if (!hasZones) {
      return {
        files: dropped,
        rejected: []
      };
    }

    const zones = [...this.zones];
    const passing = dropped.filter(file => zones.some(zone => isFileAccepted({
      accept: zone.accept,
      file
    })));
    const isSingle = zones.every(zone => zone.isSingle);
    const files = isSingle ? passing.slice(0, 1) : passing;
    return {
      files,
      rejected: dropped.filter(file => !files.includes(file))
    };
  }

  private reject({ rejected, args, transfer }: {
    rejected: readonly DataTransfer["files"][number][];
    args: DropArgs;
    transfer: DataTransfer;
  }) {
    const hasRejected = rejected.length > 0;
    if (!hasRejected) {
      return;
    }

    const refused = new DataTransfer({
      strings: new Map(),
      files: rejected,
      types: transfer.types
    });
    const event = this.makeEvent({
      type: DropEventType.drop,
      args,
      transfer: refused
    });
    for (const zone of this.zones) {
      zone.onReject?.(event);
    }
  }

  private async dispatch({ type, event }: {
    type: DropEventType;
    event: DragEvent;
  }) {
    for (const handler of this.handlers[type]) {
      await handler(event);

      if (event.isStopped) {
        return;
      }
    }
  }
}
