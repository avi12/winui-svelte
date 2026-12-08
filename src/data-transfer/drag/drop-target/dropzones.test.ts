import { roInitialize } from "@microsoft/dynwinrt";
import { addDragHandler } from "#src/data-transfer/drag/drag-source.js";
import { addDropHandler, DropEventType } from "#src/data-transfer/drag/drop-target.js";
import { FakeArgs, FakeControl } from "#src/data-transfer/drag/drop-target/test-support/fixtures.js";
import { DataPackageOperation } from "#winui/windows/application-model/data-transfer/DataPackageOperation";
import assert from "node:assert/strict";
import { test } from "node:test";

// A drop and a drag out, on stand-ins for the control and WinUI's event
// arguments: the handlers the control gets are called the way WinUI calls
// them, with no window and no input.

roInitialize();

test("preventDefault in dragstart cancels the drag, and drag repeats with the cursor on the clock", async () => {
  const control = new FakeControl();
  const positions: number[] = [];
  const ticking: {
    tick: () => void;
    isStopped: boolean;
  } = {
    tick: () => undefined,
    isStopped: false
  };
  function clock() {
    return {
      every(onTick: () => void) {
        ticking.tick = onTick;
        return () => {
          ticking.isStopped = true;
        };
      },
      cursor() {
        return {
          x: 5,
          y: 6
        };
      }
    };
  }
  addDragHandler({
    control,
    type: "dragstart",
    clock,
    handler(event) {
      event.dataTransfer.setData("text/plain", "x");
    }
  });
  addDragHandler({
    control,
    type: "drag",
    clock,
    handler(event) {
      positions.push(event.clientX, event.clientY);
    }
  });
  const start = {
    cancel: false,
    allowedOperations: 0,
    data: {
      setText: () => undefined
    },
    getDeferral: () => ({ complete: () => undefined })
  };
  control.raise({
    name: "starting",
    args: start
  });
  await new Promise(resolve => setTimeout(resolve, 10));
  ticking.tick();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(positions, [5, 6]);
  control.raise({
    name: "completed",
    args: {
      dropResult: DataPackageOperation.None
    }
  });
  assert.equal(ticking.isStopped, true);

  const cancelled = new FakeControl();
  addDragHandler({
    control: cancelled,
    type: "dragstart",
    handler: event => event.preventDefault()
  });
  const second = {
    cancel: false,
    allowedOperations: 0,
    data: {
      setText: () => undefined
    },
    getDeferral: () => ({ complete: () => undefined })
  };
  cancelled.raise({
    name: "starting",
    args: second
  });
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(second.cancel, true);
});

test("dragenter says where the drag came from and dragleave where it goes", () => {
  const first = new FakeControl();
  const second = new FakeControl();
  const seen: [string, unknown][] = [];
  const removals = [first, second].flatMap(control => [DropEventType.dragenter, DropEventType.dragleave].map(type => addDropHandler({
    control,
    type,
    handler: event => seen.push([event.type, event.relatedTarget])
  })));

  first.raise({
    name: "enter",
    args: new FakeArgs()
  });
  first.raise({
    name: "leave",
    args: Object.assign(new FakeArgs(), { destination: second })
  });
  second.raise({
    name: "enter",
    args: new FakeArgs()
  });
  second.raise({
    name: "leave",
    args: Object.assign(new FakeArgs(), { destination: null })
  });
  first.raise({
    name: "enter",
    args: new FakeArgs()
  });

  assert.deepEqual(seen.map(([type]) => type), ["dragenter", "dragleave", "dragenter", "dragleave", "dragenter"]);
  const related = seen.map(([, target]) => target);
  assert.equal(related[0], null);
  assert.equal(related[1], second);
  assert.equal(related[2], first);
  assert.equal(related[3], null);
  assert.equal(related[4], null);
  for (const remove of removals) {
    remove();
  }
});
