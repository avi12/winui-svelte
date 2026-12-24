import { SampleForm } from "./sample.ts";
import type { SyntaxSample } from "./sample.ts";
import { syntaxSamples } from "./samples.ts";

/** One sample in one of the places it can stand, as a file of an app. */
export interface SampleFile {
  readonly sample: SyntaxSample;
  readonly form: SampleForm;
  readonly name: string;
  readonly code: string;
}

function inFunction(code: string) {
  return `async function run() {\n${code}\nreturn result;\n}`;
}

const writers = {
  [SampleForm.MODULE]: code => `${code}\nexport { result };\n`,
  [SampleForm.RUNES]: code => `${code}\nexport { result };\nexport const held = $state({ result });\n`,
  [SampleForm.COMPONENT]: code => `<script module lang="ts">\n${code}\nexport { result };\n</script>\n\n<script lang="ts">\nlet count = $state(0);\n</script>\n`,
  // The same function where it runs and where Svelte rewrites it: a component's instance script is never run here
  [SampleForm.FUNCTION]: code => `<script module lang="ts">\nexport ${inFunction(code)}\n</script>\n\n<script lang="ts">\nlet count = $state(0);\n${inFunction(code).replace("run()", "runInInstance()")}\n</script>\n`
} as const satisfies Record<SampleForm, (code: string) => string>;
const EXTENSIONS = {
  [SampleForm.MODULE]: ".ts",
  [SampleForm.RUNES]: ".svelte.ts",
  [SampleForm.COMPONENT]: ".svelte",
  [SampleForm.FUNCTION]: ".svelte"
} as const satisfies Record<SampleForm, string>;

/** Every sample in every place it can stand. */
export function sampleFiles() {
  return syntaxSamples.flatMap((sample, i) => (sample.forms ?? Object.values(SampleForm)).map(form => ({
    sample,
    form,
    name: `sample-${i}-${form}${EXTENSIONS[form]}`,
    code: writers[form](sample.code)
  }) satisfies SampleFile));
}
