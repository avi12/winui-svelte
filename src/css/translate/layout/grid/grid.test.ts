import assert from "node:assert/strict";
import { test } from "node:test";
import { placeChildren } from "./grid-flow.ts";
import { AUTO_LINE, GridLineError, parseGridLine, resolvePlacement } from "./grid-lines.ts";
import { gridLonghands, gridTemplateLonghands } from "./grid-shorthand.ts";
import { parseTrackList } from "./track-list.ts";

const ROWS = "grid's rows";
const FLOW = {
  isColumn: false,
  isDense: false
};

function line(text: string) {
  const parsed = parseGridLine(text);
  assert.ok(parsed !== null, text);
  return parsed;
}

function place({ start, end, tracks }: {
  start: string;
  end: string;
  tracks: string;
}) {
  return resolvePlacement({
    start: line(start),
    end: line(end),
    names: parseTrackList(tracks).names,
    what: ROWS
  });
}

function cells(texts: readonly string[]) {
  return texts.map(text => {
    const [row = "auto", column = "auto"] = text.split(" ; ");
    const [rowStart = "auto", rowEnd = "auto"] = row.split(" / ");
    const [columnStart = "auto", columnEnd = "auto"] = column.split(" / ");
    return {
      row: resolvePlacement({
        start: line(rowStart),
        end: line(rowEnd),
        names: [[]],
        what: ROWS
      }),
      column: resolvePlacement({
        start: line(columnStart),
        end: line(columnEnd),
        names: [[]],
        what: ROWS
      })
    };
  });
}

function spots(placed: ReturnType<typeof placeChildren>) {
  return placed.map(({ row, column }) => `${row.start},${column.start}`);
}

test("a track list writes its repetitions out, with the names of each line", () => {
  assert.deepEqual(parseTrackList("[full] 20px repeat(2, [col] minmax(0px, 1fr)) [end]"), {
    sizes: ["20px", "minmax(0px, 1fr)", "minmax(0px, 1fr)"],
    names: [["full"], ["col"], ["col"], ["end"]]
  });
  assert.deepEqual(parseTrackList("none").sizes, []);
});

test("a line is a number from either end, a name, the nth of a name, or a span", () => {
  const tracks = "[full-start] 1fr [main-start] 1fr [main-end] 1fr [full-end]";
  assert.deepEqual(
    place({
      start: "1",
      end: "-1",
      tracks
    }), {
      start: 1,
      span: 3
    }
  );
  assert.deepEqual(
    place({
      start: "main",
      end: "main",
      tracks
    }), {
      start: 2,
      span: 1
    }
  );
  assert.deepEqual(
    place({
      start: "2",
      end: "full-end",
      tracks
    }), {
      start: 2,
      span: 2
    }
  );
  assert.deepEqual(
    place({
      start: "col 2",
      end: "span 2",
      tracks: "[col] 1fr [col] 1fr [col] 1fr"
    }), {
      start: 2,
      span: 2
    }
  );
  assert.deepEqual(
    place({
      start: "span 2",
      end: "-1",
      tracks
    }), {
      start: 2,
      span: 2
    }
  );
  assert.deepEqual(
    place({
      start: "1",
      end: "span full-end",
      tracks
    }), {
      start: 1,
      span: 3
    }
  );
});

test("lines in the wrong order swap, and one line twice is one track", () => {
  assert.deepEqual(
    place({
      start: "4",
      end: "2",
      tracks: "none"
    }), {
      start: 2,
      span: 2
    }
  );
  assert.deepEqual(
    place({
      start: "3",
      end: "3",
      tracks: "none"
    }), {
      start: 3,
      span: 1
    }
  );
});

test("a line that is not there is an error that names it", () => {
  assert.throws(() => place({
    start: "side",
    end: "auto",
    tracks: "1fr"
  }), error => error instanceof GridLineError && error.message === "the grid's rows has no line or area named side");
  assert.throws(() => place({
    start: "-4",
    end: "auto",
    tracks: "1fr 1fr"
  }), /has 2 explicit tracks, so there is no line -4/u);
  assert.equal(parseGridLine("0"), null);
  assert.equal(parseGridLine("1.5"), null);
  assert.deepEqual(parseGridLine("auto"), AUTO_LINE);
});

test("the flow fills row after row, around the children that have a place", () => {
  const placed = placeChildren({
    children: cells(["auto", "1 ; 2", "auto", "auto ; auto / span 2", "auto"]),
    flow: FLOW,
    tracks: 3
  });
  assert.deepEqual(spots(placed), ["1,1", "1,2", "1,3", "2,1", "2,3"]);
});

test("a flow leaves holes behind it unless it is dense", () => {
  const children = cells(["auto", "auto ; auto / span 2", "auto ; auto / span 2", "auto"]);
  const sparse = placeChildren({
    children,
    flow: FLOW,
    tracks: 3
  });
  const dense = placeChildren({
    children: cells(["auto ; auto / span 2", "auto ; auto / span 2", "auto"]),
    flow: {
      ...FLOW,
      isDense: true
    },
    tracks: 3
  });
  assert.deepEqual(spots(sparse), ["1,1", "1,2", "2,1", "2,3"]);
  assert.deepEqual(spots(dense), ["1,1", "2,1", "1,3"]);
});

test("a flow by column fills column after column, and a child keeps the row it names", () => {
  const placed = placeChildren({
    children: cells(["auto", "auto", "auto", "2 ; auto"]),
    flow: {
      isColumn: true,
      isDense: false
    },
    tracks: 2
  });
  assert.deepEqual(spots(placed), ["1,1", "2,1", "1,2", "2,2"]);
});

test("a row in the flow that starts before the cursor goes to the next line", () => {
  const placed = placeChildren({
    children: cells(["auto", "auto", "auto ; 1"]),
    flow: FLOW,
    tracks: 2
  });
  assert.deepEqual(spots(placed), ["1,1", "1,2", "2,1"]);
});

test("grid-template and grid are their longhands", () => {
  assert.deepEqual(gridTemplateLonghands("[top] \"a a\" 40px [mid] \"b c\" / 1fr 2fr"), [
    ["grid-template-rows", "[top] 40px [mid] auto"],
    ["grid-template-columns", "1fr 2fr"],
    ["grid-template-areas", "\"a a\" \"b c\""]
  ]);
  assert.deepEqual(gridLonghands("auto-flow dense 40px / 1fr 1fr"), [
    ["grid-template-rows", "none"],
    ["grid-template-columns", "1fr 1fr"],
    ["grid-template-areas", "none"],
    ["grid-auto-flow", "row dense"],
    ["grid-auto-rows", "40px"]
  ]);
  assert.deepEqual(gridLonghands("auto / auto-flow"), [
    ["grid-template-rows", "auto"],
    ["grid-template-columns", "none"],
    ["grid-template-areas", "none"],
    ["grid-auto-flow", "column"],
    ["grid-auto-columns", "auto"]
  ]);
  assert.equal(gridTemplateLonghands("1fr"), null);
});
