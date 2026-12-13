import { cssColorOf } from "winui-svelte-ide/css/css-color.ts";
import { codePointOf } from "winui-svelte-ide/completions/glyph-table.ts";
import { cachedSourceFileCount, useTypeScript } from "winui-svelte-ide/editing/prop-types.ts";
import { spotsOf } from "./spots.ts";
import { inlineDecorationsOf } from "./spots/spot-decorations.ts";
import { literalsOf } from "./expressions/string-literals.ts";
import typescript from "typescript";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

const PROJECT = mkdtempSync(path.join(tmpdir(), "winui-spots-"));

function write({ file, text }: {
  file: string;
  text: string;
}) {
  mkdirSync(path.dirname(path.join(PROJECT, file)), { recursive: true });
  writeFileSync(path.join(PROJECT, file), text);
}

// A component of the project: its props typed in its script, as Svelte 5 writes them
function component({ file, script }: {
  file: string;
  script: string;
}) {
  write({
    file,
    text: `<script lang="ts">\n  import type { FontFamilyInput, GlyphInput } from "winui-svelte/components";\n  ${script}\n</script>\n`
  });
}

const FIXTURES = [
  {
    file: "package.json",
    text: JSON.stringify({
      dependencies: {
        "winui-svelte": "*"
      },
      imports: {
        "#src/*.svelte": "./ui/*.svelte"
      }
    })
  },
  {
    file: "tsconfig.json",
    text: `{ // paths, as SvelteKit and a project write them
  "compilerOptions": { "strict": true, "paths": { "@/*": ["./ui/*"], "$lib/*": ["./src/lib/*"] }, },
}`
  },
  {
    file: "node_modules/winui-svelte/package.json",
    text: JSON.stringify({
      name: "winui-svelte",
      exports: {
        "./components": {
          types: "./components.d.ts"
        }
      }
    })
  },
  {
    file: "node_modules/winui-svelte/components.d.ts",
    text: "export type GlyphInput = \"Save\" | \"Play\" | (string & Record<never, never>) | readonly number[];\n"
      + "export type FontFamilyInput = (string & Record<never, never>) | { family: string };\n"
      + "export type FluentGlyphName = \"Save\" | \"Accept\";\n"
      + "export type FluentGlyphValue = FluentGlyphName | 1 | 2;\n"
      + "export type FontFamilyName = \"Arial\" | \"Consolas\";\n"
      + "export declare const FontIcon: (internals: unknown, props: { glyph: GlyphInput }) => {};\n"
  },
  {
    file: "node_modules/svelte/package.json",
    text: JSON.stringify({
      name: "svelte",
      types: "./index.d.ts"
    })
  },
  {
    file: "node_modules/svelte/index.d.ts",
    text: "export type ComponentProps<T> = T extends (internals: any, props: infer P) => any ? P : never;\n"
  }
];
for (const fixture of FIXTURES) {
  write(fixture);
}

component({
  file: "Label.svelte",
  script: "interface Props { face: FontFamilyInput; icon?: GlyphInput; other?: string }\n  let { face, icon }: Props = $props();"
});
component({
  file: "Base.svelte",
  script: "import type { ComponentProps } from \"svelte\";\n  import Label from \"./Label.svelte\";\n  let props: ComponentProps<typeof Label> = $props();"
});
component({
  file: "MyIcon.svelte",
  script: "import type { ComponentProps } from \"svelte\";\n  import { FontIcon } from \"winui-svelte/components\";\n  let props: ComponentProps<typeof FontIcon> = $props();"
});
component({
  file: "ui/cards/Card.svelte",
  script: "let { glyph }: { glyph: GlyphInput } = $props();"
});
component({
  file: "src/lib/Lib.svelte",
  script: "let { icon }: { icon: GlyphInput } = $props();"
});
const FILE = path.join(PROJECT, "A.svelte");
useTypeScript(typescript);

async function found(text: string) {
  return (await spotsOf({
    text,
    file: FILE
  })).map(spot => `${spot.kind}:${text.slice(spot.start, spot.end)}`);
}

test("the probe keeps the parsed files of its last documents only, however many were asked about", async () => {
  async function ask(iDocument: number) {
    write({
      file: `own/Module${iDocument}.ts`,
      text: `export const value${iDocument} = ${iDocument};\n`
    });
    const text = `<script lang="ts">import Label from "./Label.svelte"; import { value${iDocument} } from "./own/Module${iDocument}.ts";</script><Label face="Arial" />`;
    await spotsOf({
      text,
      file: path.join(PROJECT, `Document${iDocument}.svelte`)
    });
  }

  const documents = 12;
  await ask(0);
  await ask(1);
  const afterTwo = cachedSourceFileCount();
  for (let i = 2; i < documents; i++) {
    await ask(i);
  }

  assert.equal(cachedSourceFileCount(), afterTwo);
});

test("a style directive and a style attribute give a spot for each color", async () => {
  assert.deepEqual(await found("<Border style:color=\"yellow\" />"), ["color:yellow"]);
  assert.deepEqual(
    await found("<Border style=\"color: red; width: 4px; background-color: #0af\" />"),
    ["color:red", "color:#0af"]
  );
});

test("a color prop is a spot, and so is a half-typed one, so that its names can be completed", async () => {
  assert.deepEqual(await found("<Border background=\"red\" />"), ["color:red"]);
  assert.deepEqual(await found("<Border background=\"notacolor\" />"), ["color:notacolor"]);
});

test("a font family list gives a spot for each family, quotes aside", async () => {
  assert.deepEqual(
    await found("<TextBlock fontFamily=\"'Segoe UI', Arial\" />"),
    ["font:'Segoe UI'", "font:Arial"]
  );
  assert.deepEqual(await found("<Border style=\"font-family: Consolas\" />"), ["font:Consolas"]);
});

test("a wrapper component's props typed GlyphInput and FontFamilyInput are spots", async () => {
  const text = "<script lang=\"ts\">import Label from \"./Label.svelte\";</script><Label face=\"Arial\" icon=\"Save\" other=\"x\" />";
  assert.deepEqual(await found(text), ["font:Arial", "glyph:Save"]);
});

test("a SystemFont member is a spot of its family, and glyph members combine in an array", async () => {
  assert.deepEqual(await found("<TextBlock fontFamily={SystemFont.SegoeUI} />"), ["font:SegoeUI"]);
  const [spot] = await spotsOf({
     text: "<TextBlock fontFamily={SystemFont.SegoeUI} />",
     file: FILE 
  });
  assert.equal(spot?.text, "Segoe UI");
  assert.deepEqual(await found("<FontIcon glyph={[FluentGlyph.Save, FluentGlyph.Add]} />"), ["glyph:Save", "glyph:Add"]);
});

test("each string of an expression is a spot of the prop's kind", async () => {
  assert.deepEqual(
    await found("<FontIcon glyph={isReady ? \"Play\" : 'CheckMark'} />"),
    ["glyph:Play", "glyph:CheckMark"]
  );
  assert.deepEqual(await found("<Border background={isOn ? \"red\" : count} />"), ["color:red"]);
  assert.deepEqual(await found("<Border style:color={isOn ? \"red\" : \"blue\"} />"), ["color:red", "color:blue"]);
  assert.deepEqual(await found("<TextBlock fontFamily={isOn ? \"Arial\" : \"Consolas\"} />"), ["font:Arial", "font:Consolas"]);
  assert.deepEqual(await found("<TextBlock text={isOn ? \"Play\" : \"Save\"} />"), []);
});

test("a wrapper component's GlyphInput and FontFamilyInput props take expressions too", async () => {
  const text = "<script lang=\"ts\">import Label from \"./Label.svelte\";</script><Label face={isOn ? \"Arial\" : \"Consolas\"} icon={isOn ? \"Save\" : \"Play\"} other={isOn ? \"x\" : \"y\"} />";
  assert.deepEqual(await found(text), ["font:Arial", "font:Consolas", "glyph:Save", "glyph:Play"]);
});

test("a project without the dependency has no spots", async () => {
  const other = mkdtempSync(path.join(tmpdir(), "no-winui-"));
  writeFileSync(
    path.join(other, "package.json"), JSON.stringify({
      dependencies: {}
    })
  );
  assert.deepEqual(
    await spotsOf({
      text: "<Border style:color=\"red\" />",
      file: path.join(other, "A.svelte")
    }), []
  );
});

test("a CSS color becomes rrggbb", () => {
  assert.equal(cssColorOf("red"), "#ff0000");
  assert.equal(cssColorOf("#0af"), "#00aaff");
  assert.equal(cssColorOf("nope"), undefined);
});

async function values(text: string) {
  return (await spotsOf({
    text,
    file: FILE
  })).map(spot => `${text.slice(spot.start, spot.end)}=${spot.text}`);
}

test("a name the file binds to a string is a spot on the name, of the string it stands for", async () => {
  assert.deepEqual(await values("<script>const icon = \"Save\";</script><FontIcon glyph={icon} />"), ["icon=Save"]);
  assert.deepEqual(
    await values("<script>let icon = $state(\"Save\");</script><FontIcon glyph={on ? icon : \"Home\"} />"),
    ["icon=Save", "Home=Home"]
  );
  assert.deepEqual(await values("<script>let { icon = \"Save\" } = $props();</script><FontIcon glyph={icon} />"), ["icon=Save"]);
  assert.deepEqual(await values("<script>const glyph = \"Home\";</script><FontIcon {glyph} />"), ["glyph=Home"]);
  assert.deepEqual(await values("<script>const tint = \"red\";</script><TextBlock foreground={tint} />"), ["tint=red"]);
});

test("a FluentGlyph member is a spot on its name", async () => {
  assert.deepEqual(await values("<FontIcon glyph={FluentGlyph.Home} />"), ["Home=Home"]);
  assert.deepEqual(await values("<FontIcon glyph={FluentGlyph[\"Home\"]} />"), ["Home=Home"]);
});

test("a component that takes on another's props takes its GlyphInput props too, and $lib is followed", async () => {
  assert.deepEqual(await values("<script lang=\"ts\">import Base from \"./Base.svelte\";</script><Base icon=\"Save\" />"), ["Save=Save"]);
  assert.deepEqual(await values("<script lang=\"ts\">import MyIcon from \"./MyIcon.svelte\";</script><MyIcon glyph=\"Save\" />"), ["Save=Save"]);
  assert.deepEqual(await values("<script lang=\"ts\">import Lib from \"$lib/Lib.svelte\";</script><Lib icon=\"Save\" />"), ["Save=Save"]);
});

test("a component imported through package.json imports or tsconfig paths is followed", async () => {
  assert.deepEqual(await values("<script lang=\"ts\">import Card from \"#src/cards/Card.svelte\";</script><Card glyph=\"View\" />"), ["View=View"]);
  assert.deepEqual(await values("<script lang=\"ts\">import Card from \"@/cards/Card.svelte\";</script><Card glyph=\"View\" />"), ["View=View"]);
});

test("a glyph written as an HTML entity has its icon", () => {
  assert.notEqual(codePointOf("&#xE80F;"), undefined);
  assert.equal(codePointOf("&#xE80F;"), codePointOf(String.fromCodePoint(0xE80F)));
});

component({
  file: "frames/OptionalFrame.svelte",
  script: "let { glyph, children }: { glyph?: GlyphInput | null; children?: unknown } = $props();"
});
component({
  file: "frames/GenericFrame.svelte",
  script: "let { glyph } = $props<{ glyph?: GlyphInput }>();"
});
component({
  file: "frames/ExtendedFrame.svelte",
  script: "interface Props extends Record<string, unknown> { glyph: GlyphInput }\n  let { glyph, ...rest }: Props = $props();"
});
component({
  file: "frames/OmitFrame.svelte",
  script: "import type { ComponentProps } from \"svelte\";\n  import { FontIcon } from \"winui-svelte/components\";\n  type Props = Omit<ComponentProps<typeof FontIcon>, \"size\"> & { title?: string };\n  let { title, ...rest }: Props = $props();"
});
component({
  file: "frames/NamedFrame.svelte",
  script: "import type { FluentGlyphName } from \"winui-svelte/components\";\n  let { glyph }: { glyph: FluentGlyphName } = $props();"
});
component({
  file: "frames/ModuleFrame.svelte",
  script: "let { glyph }: { glyph: GlyphInput } = $props();"
});
write({
  file: "frames/CardFrame.svelte",
  text: "<script lang=\"ts\" module>\n  import type { GlyphInput } from \"winui-svelte/components\";\n  export interface FrameProps { glyph: GlyphInput }\n</script>\n<script lang=\"ts\">\n  import OptionalFrame from \"./OptionalFrame.svelte\";\n  let { glyph }: FrameProps = $props();\n</script>\n<OptionalFrame {glyph} />\n"
});

const FRAME_NAMES = ["OptionalFrame", "GenericFrame", "ExtendedFrame", "OmitFrame", "NamedFrame", "CardFrame"];
for (const name of FRAME_NAMES) {
  test(`a ${name} forwarding a glyph prop is a spot for an enum member, a string and a ternary`, async () => {
    const script = `<script lang="ts">import ${name} from "./frames/${name}.svelte";</script>`;
    assert.deepEqual(await values(`${script}<${name} glyph={FluentGlyph.Accept} />`), ["Accept=Accept"]);
    assert.deepEqual(await values(`${script}<${name} glyph="Save" />`), ["Save=Save"]);
    assert.deepEqual(await values(`${script}<${name} glyph={on ? FluentGlyph.Accept : "Save"} />`), ["Accept=Accept", "Save=Save"]);
  });
}

test("a glyph or font a script gives to a typed place is a spot, and a plain string is not", async () => {
  const script = "<script lang=\"ts\">\n  import type { GlyphInput, FontFamilyInput } from \"winui-svelte/components\";\n  import { FluentGlyph, SystemFont } from \"winui-svelte/components\";\n"
    + "  const icon: GlyphInput = \"Save\";\n  const plain = \"Save\";\n  const face: FontFamilyInput = \"Arial, Consolas\";\n"
    + "  const options: { glyph: GlyphInput } = { glyph: FluentGlyph.Accept };\n  function show(glyph: GlyphInput) {}\n  show(\"Play\");\n"
    + "  const family: FontFamilyInput = SystemFont.SegoeUI;\n  const label: string = \"Save\";\n</script>";
  assert.deepEqual(await values(script), ["Save=Save", "Arial=Arial", "Consolas=Consolas", "Accept=Accept", "Play=Play", "SegoeUI=Segoe UI"]);
});

test("a TypeScript file's typed values are spots", async () => {
  const source = "import type { GlyphInput } from \"winui-svelte/components\";\nexport const icons: GlyphInput[] = [\"Save\", \"Play\"];\nexport const other = [\"Save\"];\n";
  const spots = await spotsOf({
    text: source,
    file: path.join(PROJECT, "icons.ts")
  });
  assert.deepEqual(spots.map(spot => source.slice(spot.start, spot.end)), ["Save", "Play"]);
});

test("every form of a value gives one spot per value, never two at the same place", async () => {
  const forms = [
    "<FontIcon glyph=\"Play\" />",
    "<FontIcon glyph={\"Play\"} />",
    "<FontIcon glyph={`Play`} />",
    "<FontIcon glyph={isOn ? \"Play\" : \"Save\"} />",
    "<FontIcon glyph={FluentGlyph.Play} />",
    "<FontIcon glyph={FluentGlyph[\"Play\"]} />",
    "<FontIcon glyph={isOn ? FluentGlyph.Play : \"Save\"} />",
    "<TextBlock fontFamily=\"Arial\" />",
    "<TextBlock fontFamily={`Arial`} />",
    "<TextBlock fontFamily={isOn ? \"Arial\" : SystemFont.SegoeUI} />",
    "<Border background=\"red\" />",
    "<Border background={`red`} />",
    "<Border background={isOn ? \"red\" : \"blue\"} />",
    "<Border style:color=\"red\" />",
    "<Border style=\"color: red; font-family: Arial\" />"
  ];
  for (const text of forms) {
    const spots = await spotsOf({
      text,
      file: FILE
    });
    const starts = spots.map(spot => spot.start);
    assert.equal(new Set(starts).size, starts.length, text);
    assert.ok(spots.length > 0, text);
  }
});

// One preview per value, in every form it is written: the number of spots, and of the decorations drawn from them
const SCRIPT_HEAD = "<script lang=\"ts\">\n  import type { GlyphInput, FontFamilyInput } from \"winui-svelte/components\";\n  import { FluentGlyph, SystemFont } from \"winui-svelte/components\";\n";
// Name, text, the spots it gives, and how many decorations they draw
const FORMS: [string, string, string[], number][] = [
  ["a string", "<FontIcon glyph=\"Play\" />", ["glyph:Play"], 1],
  ["an expression string", "<FontIcon glyph={\"Play\"} />", ["glyph:Play"], 1],
  ["a template without substitutions", "<FontIcon glyph={`Play`} />", ["glyph:Play"], 1],
  ["a template with static parts", "<FontIcon glyph={`Play${suffix}`} />", ["glyph:Play"], 1],
  ["a template with static parts on both sides", "<TextBlock fontFamily={`Arial${other}Consolas`} />", ["font:Arial", "font:Consolas"], 0],
  ["a template with a string in its substitution", "<FontIcon glyph={`${on ? \"Play\" : \"Save\"}`} />", ["glyph:Play", "glyph:Save"], 2],
  ["a ternary", "<FontIcon glyph={on ? \"Play\" : \"Save\"} />", ["glyph:Play", "glyph:Save"], 2],
  ["an enum member", "<FontIcon glyph={FluentGlyph.Play} />", ["glyph:Play"], 1],
  ["an indexed enum member", "<FontIcon glyph={FluentGlyph[\"Play\"]} />", ["glyph:Play"], 1],
  ["a font enum member", "<TextBlock fontFamily={SystemFont.SegoeUI} />", ["font:SegoeUI"], 0],
  ["a color string", "<Border background=\"red\" />", ["color:red"], 1],
  ["a color template", "<Border background={`red`} />", ["color:red"], 1],
  ["a color ternary", "<Border background={on ? \"red\" : \"blue\"} />", ["color:red", "color:blue"], 2],
  ["a style directive", "<Border style:color=\"red\" />", ["color:red"], 1],
  ["a style attribute", "<Border style=\"color: red; font-family: Arial\" />", ["color:red", "font:Arial"], 1],
  ["a const reference", "<script>const icon = \"Play\";</script><FontIcon glyph={icon} />", ["glyph:icon"], 1],
  ["a const reference in a ternary", "<script>const icon = \"Play\";</script><FontIcon glyph={on ? icon : \"Save\"} />", ["glyph:icon", "glyph:Save"], 2],
  ["a script string", `${SCRIPT_HEAD}  const icon: GlyphInput = "Save";\n</script>`, ["glyph:Save"], 1],
  ["a script template", `${SCRIPT_HEAD}  const icon: GlyphInput = \`Save\`;\n</script>`, ["glyph:Save"], 1],
  ["a script template with a substitution", `${SCRIPT_HEAD}  const icon: GlyphInput = \`Save\${n}\`;\n</script>`, ["glyph:Save"], 1],
  ["a script ternary", `${SCRIPT_HEAD}  const icon: GlyphInput = on ? "Save" : FluentGlyph.Play;\n</script>`, ["glyph:Save", "glyph:Play"], 2],
  ["a script font family", `${SCRIPT_HEAD}  const face: FontFamilyInput = SystemFont.SegoeUI;\n</script>`, ["font:SegoeUI"], 0]
];
for (const [name, text, expected, decorations] of FORMS) {
  test(`${name} is previewed exactly once per value`, async () => {
    const spots = await spotsOf({
      text,
      file: FILE
    });
    const shown = spots.map(spot => `${spot.kind}:${text.slice(spot.start, spot.end)}`);
    assert.deepEqual(shown, expected);
    assert.equal(new Set(spots.map(spot => `${spot.kind}:${spot.start}`)).size, spots.length, "a spot twice at one place");
    assert.equal(inlineDecorationsOf(spots).length, decorations);
    assert.equal(inlineDecorationsOf([...spots, ...spots]).length, decorations, "a spot found twice draws twice");
  });
}

test("template literals are read as their static parts, and a substitution's strings", () => {
  function texts(expression: string) {
    return literalsOf({
      expression
    }).map(literal => literal.text);
  }

  assert.deepEqual(texts("on ? `a${b}c` : 'd'"), ["a", "c", "d"]);
  assert.deepEqual(texts("`${`x${y}`}`"), ["x"]);
  assert.deepEqual(texts("`${{ a: \"q\" }.a}z`"), ["q", "z"]);
  assert.deepEqual(texts("`\\`${a}`"), ["\\`"]);
  assert.deepEqual(texts("``"), [""]);
});
