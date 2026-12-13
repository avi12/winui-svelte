import assert from "node:assert/strict";
import { after, test } from "node:test";

import { ValueKind } from "winui-svelte-ide/previews/value-kinds/value-kind-table.ts";

import { valueInlays } from "#src/inlays/value-inlays.ts";
import { attributeKindOf } from "winui-svelte-ide/previews/value-kinds/attribute-kinds.ts";
import { valueSvg } from "winui-svelte-ide/previews/value-kinds/value-drawings.ts";
import { createProjects, writeProjectFile } from "#src/testing/projects.ts";

const projects = await createProjects();
after(() => projects.remove());
const COLOR = "#d4d4d4";
const DEPENDENT = await writeProjectFile({
  project: projects.dependent,
  name: "A.svelte",
  content: ""
});
const UNRELATED = await writeProjectFile({
  project: projects.unrelated,
  name: "A.svelte",
  content: ""
});

test("a prop's kind comes from its type, through the elements it inherits from", () => {
  assert.equal(
    attributeKindOf({
     tag: "Border",
     attribute: "cornerRadius" 
  }), ValueKind.CORNER_RADIUS
  );
  assert.equal(
    attributeKindOf({
     tag: "Border",
     attribute: "margin" 
  }), ValueKind.THICKNESS
  );
  assert.equal(
    attributeKindOf({
     tag: "stack-panel",
     attribute: "orientation" 
  }), ValueKind.ORIENTATION
  );
  assert.equal(
    attributeKindOf({
     tag: "Border",
     attribute: "horizontalAlignment" 
  }), ValueKind.HORIZONTAL_ALIGNMENT
  );
  assert.equal(
    attributeKindOf({
     tag: "Border",
     attribute: "isEnabled" 
  }), ValueKind.NONE
  );
  assert.equal(
    attributeKindOf({
     tag: "NotAComponent",
     attribute: "margin" 
  }), ValueKind.NONE
  );
});

test("each drawn kind answers an svg for a value it understands and nothing for the rest", () => {
  const drawn = [
    {
       kind: ValueKind.THICKNESS,
       value: "8,4" 
    },
    {
       kind: ValueKind.CORNER_RADIUS,
       value: "4" 
    },
    {
       kind: ValueKind.HORIZONTAL_ALIGNMENT,
       value: "Right" 
    },
    {
       kind: ValueKind.VERTICAL_ALIGNMENT,
       value: "Stretch" 
    },
    {
       kind: ValueKind.ORIENTATION,
       value: "Vertical" 
    }
  ];
  for (const { kind, value } of drawn) {
    assert.match(
      valueSvg({
       kind,
       value,
       color: COLOR 
    }) ?? "", /^<svg /u, kind
    );
    assert.equal(
      valueSvg({
       kind,
       value: "{x}",
       color: COLOR 
    }), undefined, `${kind} on an expression`
    );
  }

  assert.equal(
    valueSvg({
     kind: ValueKind.COLOR,
     value: "red",
     color: COLOR 
  }), undefined
  );
});

test("a thicker side draws a smaller inner box", () => {
  const thin = valueSvg({
     kind: ValueKind.THICKNESS,
     value: "0",
     color: COLOR 
  });
  const thick = valueSvg({
     kind: ValueKind.THICKNESS,
     value: "16",
     color: COLOR 
  });
  assert.notEqual(thin, thick);
});

test("a file of a project that uses the library gets a picture before each value that looks like something", async () => {
  const markup = '<Border margin="8" cornerRadius="4" isEnabled="true" horizontalAlignment="Left" />';
  const inlays = await valueInlays({
     text: markup,
     path: DEPENDENT,
     foreground: COLOR 
  });
  assert.deepEqual(inlays.map(inlay => inlay.offset), [
    markup.indexOf('"8"') + 1,
    markup.indexOf('"4"') + 1,
    markup.indexOf('"Left"') + 1
  ]);
  assert.deepEqual(
    await valueInlays({
     text: markup,
     path: UNRELATED,
     foreground: COLOR 
  }), []
  );
});

test("every kind the table names has a drawing, or is on the list of those that have none", () => {
  const samples = new Map([
    [ValueKind.TEXT_ALIGNMENT, "Center"],
    [ValueKind.STRETCH, "UniformToFill"],
    [ValueKind.PEN_CAP, "Triangle"],
    [ValueKind.PEN_JOIN, "Bevel"],
    [ValueKind.FONT_WEIGHT, "SemiBold"],
    [ValueKind.FONT_STYLE, "Italic"]
  ]);
  for (const [kind, value] of samples) {
    assert.match(
      valueSvg({
       kind,
       value,
       color: COLOR 
    }) ?? "", /^<svg /u, kind
    );
    assert.equal(
      valueSvg({
       kind,
       value: "{x}",
       color: COLOR 
    }), undefined, `${kind} on an expression`
    );
  }

  const drawn = new Set<string>([...samples.keys(), ValueKind.THICKNESS, ValueKind.CORNER_RADIUS, ValueKind.HORIZONTAL_ALIGNMENT, ValueKind.VERTICAL_ALIGNMENT, ValueKind.ORIENTATION]);
  const handledElsewhere = new Set<string>([ValueKind.NONE, ValueKind.COLOR, ValueKind.BRUSH, ValueKind.IMAGE, ValueKind.FONT_FAMILY, ValueKind.GLYPH]);
  const missing = Object.values(ValueKind).filter(kind => !drawn.has(kind) && !handledElsewhere.has(kind));
  assert.deepEqual(missing, []);
});
