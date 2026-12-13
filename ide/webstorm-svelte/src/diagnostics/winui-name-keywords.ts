import { winuiNameIssues } from "winui-svelte-ide/diagnostics/winui-name-keywords.ts";
import { DiagnosticSeverity } from "intellij-svelte/entrypoints";

/** A value written as WinUI's name (`cursor: SizeAll`) is an error, with a fix to each keyword CSS writes instead. */
export function winuiNameDiagnostics(text: string) {
  return winuiNameIssues(text).map(({ start, end, message, keywords }) => ({
    start,
    end,
    message,
    severity: DiagnosticSeverity.ERROR,
    fixes: keywords.map(keyword => ({
      title: `Write \`${keyword}\``,
      edits: [{
        start,
        end,
        text: keyword
      }]
    }))
  }));
}
