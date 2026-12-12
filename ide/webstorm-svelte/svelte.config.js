import { intellijDiagnostics } from "intellij-svelte/preprocess";

const diagnostics = intellijDiagnostics();

export default {
  preprocess: [diagnostics.preprocess],
  compilerOptions: {
    warningFilter: diagnostics.warningFilter
  }
};
