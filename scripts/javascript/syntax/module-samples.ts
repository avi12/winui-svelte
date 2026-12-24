import { MODULE_LEVEL, SampleForm } from "./sample.ts";
import type { SyntaxSample } from "./sample.ts";

/** Syntax of modules: imports, exports, and what is special about their top level. */
export const moduleSamples: readonly SyntaxSample[] = [
  {
    name: "import a text file",
    edition: 2027,
    proposals: ["Import Text"],
    webFeatures: ["text-modules"],
    code: "import text from \"./note.txt\" with { type: \"text\" };\nconst result = text;",
    result: "text \"quoted\" ${kept}\n",
    forms: MODULE_LEVEL
  }, {
    name: "import a text file as the code runs",
    edition: 2027,
    proposals: ["Import Text", "Import Attributes"],
    code: "const { default: text } = await import(\"./note.txt\", { with: { type: \"text\" } });\nconst result = text.trim();",
    result: "text \"quoted\" ${kept}"
  }, {
    name: "import a text file whose name is worked out as the code runs",
    edition: 2027,
    proposals: ["Import Text"],
    code: "const texts = [];\nfor (const name of [\"one\", \"two\"]) { texts.push((await import(`./page-${name}.txt`, { with: { type: \"text\" } })).default); }\nconst result = texts.join();",
    result: "first page,second page"
  }, {
    name: "export a text file from where it is",
    edition: 2027,
    proposals: ["Import Text"],
    code: "export { default as note } from \"./note.txt\" with { type: \"text\" };\nconst result = \"exported\";",
    result: "exported",
    forms: MODULE_LEVEL
  }, {
    name: "import JSON",
    edition: 2025,
    proposals: ["JSON Modules", "Import Attributes"],
    webFeatures: ["json-modules"],
    code: "import data from \"./data.json\" with { type: \"json\" };\nconst result = `${data.a}${data[\"b-c\"]}`;",
    result: "12",
    forms: MODULE_LEVEL
  }, {
    name: "import JSON as the code runs",
    edition: 2025,
    proposals: ["JSON Modules", "Import Attributes", "import()"],
    code: "const { default: data } = await import(\"./data.json\", { with: { type: \"json\" } });\nconst result = JSON.stringify(data);",
    result: "{\"a\":1,\"b-c\":[2]}"
  }, {
    name: "using at the top level of a module",
    edition: 2027,
    proposals: ["Explicit Resource Management"],
    webFeatures: ["explicit-resource-management"],
    code: `const log = [];
export const disposed = log;
using file = { [Symbol.dispose]() { log.push("disposed"); } };
const result = log.join() + "open";`,
    result: "open",
    forms: MODULE_LEVEL
  }, {
    name: "await using at the top level of a module",
    edition: 2027,
    proposals: ["Explicit Resource Management"],
    code: `const log = [];
export const disposed = log;
await using file = { async [Symbol.asyncDispose]() { log.push("disposed"); } };
const result = log.join() + "open";`,
    result: "open",
    forms: MODULE_LEVEL
  }, {
    name: "await at the top level",
    edition: 2022,
    proposals: ["Top-level await"],
    webFeatures: ["top-level-await"],
    code: "const result = await Promise.resolve(\"awaited\");",
    result: "awaited",
    forms: MODULE_LEVEL
  }, {
    name: "names that are strings, and a namespace export",
    edition: 2022,
    webFeatures: ["js-modules"],
    code: `import { "a name" as first } from "./names.ts";
import * as names from "./names.ts";
export * as names from "./names.ts";
export { first as "another name" };
const result = first + names.default + names["a name"];`,
    result: "firstdefaultfirst",
    forms: MODULE_LEVEL
  }, {
    name: "import.meta",
    edition: 2020,
    proposals: ["import.meta"],
    code: "const result = typeof import.meta.url;",
    result: "string"
  }, {
    name: "import() of a module",
    edition: 2020,
    proposals: ["import()"],
    code: "const result = (await import(\"./names.ts\")).default;",
    result: "default"
  }, {
    name: "a hashbang",
    edition: 2023,
    proposals: ["Hashbang Grammar"],
    webFeatures: ["hashbang-comments"],
    code: "#!/usr/bin/env node\nconst result = \"ran\";",
    result: "ran",
    forms: [SampleForm.MODULE]
  }
];
