import { compileSvelte, withElementStyling } from "./compile.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const STYLED = '<script lang="ts">\n  const width = 4;\n</script>\n\n<border style="padding: 4px" class="card"></border>\n';
const PLAIN = "<border></border>\n";
const RUNTIME = "styling-runtime";

function compiled({ filename, source }: { filename: string; source: string }) {
  return compileSvelte({
    filename,
    source,
    options: {
      stylingRuntime: RUNTIME
    }
  });
}

test("a component that writes a class or a style turns styling on as it renders, before its markup", () => {
  const code = compiled({
    filename: "C:/app/Card.svelte",
    source: STYLED
  });
  const body = code.slice(code.indexOf("export default function"));
  assert.match(code, /import \{ enableElementStyling as winuiEnableElementStyling \} from "styling-runtime"/u);
  assert.match(body, /^export default function \w+\([^)]*\)\s*\{\nwinuiEnableElementStyling\(\);/u);
});

test("a component with no class or style, and a generated one that only forwards them, leave styling out", () => {
  const plain = compiled({
    filename: "C:/app/Plain.svelte",
    source: PLAIN
  });
  const generated = compiled({
    filename: "C:/app/node_modules/winui-svelte/dist/components/generated/Button.svelte",
    source: STYLED
  });
  assert.doesNotMatch(plain, /enableElementStyling/u);
  assert.doesNotMatch(generated, /enableElementStyling/u);
});

test("a component Svelte declares for hot replacement, exported by name after it, turns styling on too", () => {
  const code = withElementStyling({
    filename: "C:/app/Card.svelte",
    source: STYLED,
    code: "function Card($$anchor, $$props) {\n  $.noop();\n}\nCard = $.hmr(Card);\nexport default Card;\n",
    runtime: RUNTIME
  });
  assert.match(code, /^function Card\(\$\$anchor, \$\$props\) \{\nwinuiEnableElementStyling\(\);/mu);
  assert.match(code, /import \{ enableElementStyling as winuiEnableElementStyling \} from "styling-runtime"/u);
});
