import { importInsertOf } from "./script-import.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const REQUEST = {
  name: "Card",
  from: "lib"
};

test("a file without a script gets a new one at the top", () => {
  assert.deepEqual(
    importInsertOf({
    text: "<p />",
    request: REQUEST
  }), {
    offset: 0,
    text: "<script>\n  import { Card } from \"lib\";\n</script>\n\n"
  }
  );
});

test("the import goes in the instance script, after a module script", () => {
  const text = "<script module>import A from \"a\";</script>\n<script lang=\"ts\">\n  let x = 1;\n</script>";
  const insert = importInsertOf({
    text,
    request: {
      ...REQUEST,
      isDefault: true
    }
  });
  assert.equal(text.slice(0, insert?.offset).endsWith("<script lang=\"ts\">"), true);
  assert.equal(insert?.text, "\n  import Card from \"lib\";");
});

test("a name that a script imports, even aliased, is not imported again", () => {
  assert.equal(
    importInsertOf({
    text: "<script>import { Other as Card } from \"x\";</script>",
    request: REQUEST
  }), undefined
  );
  assert.equal(
    importInsertOf({
    text: "<script>const Card = 1; // import Card from \"x\"</script>",
    request: REQUEST
  })?.offset, 8
  );
});
