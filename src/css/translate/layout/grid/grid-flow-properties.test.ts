import { lower } from "#src/css/translate/properties/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { flowChildren } from "./grid-flow-lifecycle.ts";
import { gridFlowGroups } from "./grid-flow-properties.ts";
import type { FlowingGrid } from "./grid-flow-properties.ts";
import type { Cell } from "./grid-flow.ts";

function writesOf({ declarations, elementType = "grid" }: {
  declarations: string;
  elementType?: string;
}) {
  const { writes, errors } = lower({
    elementType,
    declarations
  });
  return {
    writes: Object.fromEntries(writes),
    message: errors.join()
  };
}

test("a flow is a write of how the grid fills, and the axis across it stays the grid's own", () => {
  const { writes, message } = writesOf({
    declarations: "grid-template-columns: 1fr 2fr; grid-auto-flow: row dense; grid-auto-rows: 40px auto"
  });
  assert.equal(message, "");
  assert.deepEqual(writes, {
    "grid-flow": "|1|||40,Auto|*,2*"
  });
});

test("a column flow keeps the columns it lists before the ones it adds", () => {
  assert.deepEqual(
    writesOf({
    declarations: "grid: 1fr 1fr / auto-flow 80px; grid-template-columns: 20px"
  }).writes, {
    "grid-flow": "1|||20|80|*,*"
  }
  );
});

test("a grid with no flow is written as before, and a child says which axes it is placed on", () => {
  assert.deepEqual(writesOf({ declarations: "grid-template-columns: 1fr; grid-template-rows: none" }).writes, {
    columns: "*",
    rows: ""
  });
  assert.deepEqual(
    writesOf({
    elementType: "border",
    declarations: "grid-column: 2; grid-row: span 2"
  }).writes, { "grid-place": "|1" }
  );
});

test("a flow on another element, or in words nobody knows, is an error", () => {
  assert.match(
    writesOf({
    elementType: "stack-panel",
    declarations: "grid-auto-flow: row"
  }).message, /grid-auto-flow has no WinUI meaning on <stack-panel>/u
  );
  assert.match(writesOf({ declarations: "grid-auto-flow: sideways" }).message, /grid-auto-flow: expected row, column or dense/u);
});

interface Item {
  readonly name: string;
  readonly cell: Cell;
}

const FREE: Cell = {
  row: {
    start: null,
    span: 1
  },
  column: {
    start: null,
    span: 1
  }
};
const GRID: FlowingGrid = {
  isColumn: false,
  isDense: false,
  listed: ["30"],
  added: ["40"],
  across: ["*", "*"],
  repeat: null
};
const ROOM = {
  available: 200,
  gap: 0
};

test("children are placed as they come, and given their places back when they go", () => {
  let items: Item[] = ["a", "b", "c"].map(name => ({
    name,
    cell: FREE
  }));
  const log: string[] = [];
  const pin = flowChildren<Item>({
    grid: GRID,
    surface: {
      children: () => items,
      identityOf: ({ name }) => name,
      cellOf: ({ cell }) => cell,
      place: ({ child, cell }) => log.push(`${child.name}@${cell.row.start},${cell.column.start}`),
      clear: ({ name }) => log.push(`clear ${name}`),
      setTracks: ({ target, lengths }) => log.push(`${target}=${lengths.join(",")}`),
      room: () => ROOM,
      release() {}
    }
  });
  pin.refresh();
  assert.deepEqual(log.splice(0), ["a@1,1", "b@1,2", "c@2,1", "rows=30,40", "columns=*,*"]);
  pin.refresh();
  assert.deepEqual(log.splice(0), [], "nothing changed");
  items = items.slice(1);
  pin.refresh();
  assert.deepEqual(log.splice(0), ["clear a", "b@1,1", "c@1,2", "rows=30", "columns=*,*"]);
  items = items.map(item => item.name === "b" ? {
    ...item,
    cell: {
      ...FREE,
      column: {
        start: null,
        span: 2
      }
    }
  } : item);
  pin.refresh();
  assert.deepEqual(log.splice(0), ["b@1,1", "c@2,1", "rows=30,40", "columns=*,*"], "a span that changed moves the rest");
  pin.release();
  assert.deepEqual(log, ["clear b", "clear c"]);
});

test("the window's groups hand the host the grid and the axes, read back from the writes", () => {
  const seen: unknown[] = [];
  const [container, child] = gridFlowGroups({
    flow({ grid }) {
      seen.push(grid);
      return () => undefined;
    },
    place({ hasRow, hasColumn }) {
      seen.push([hasRow, hasColumn]);
      return () => undefined;
    }
  });
  assert.ok(container !== undefined && child !== undefined);
  const input = {
    control: {},
    native: Object.create(null),
    refreshText() {}
  };
  container.writes["grid-flow"]?.({
    ...input,
    value: "|1||30|40|*,*"
  });
  child.writes["grid-place"]?.({
    ...input,
    value: "1|"
  });
  assert.deepEqual(seen, [{
    ...GRID,
    isDense: true
  }, [true, false]]);
});
