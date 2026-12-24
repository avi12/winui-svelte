import { builtInProposals } from "./built-ins.ts";
import type { Engine } from "./engines.ts";
import { finishedProposals } from "#scripts/javascript/syntax/proposals.ts";
import { syntaxSamples } from "#scripts/javascript/syntax/samples.ts";
import { builtIns } from "#src/ecmascript/catalogue.js";
import path from "node:path";

/** The page whose tables are written here. */
export const PAGE_FILE = path.join(import.meta.dirname, "..", "..", "..", "docs", "guide", "javascript.md");

const Section = {
  SYNTAX: "syntax",
  BUILT_INS: "built-ins"
} as const;
// What every supported runtime has had from its first release needs no row of its own
const FIRST_EDITION = 2025;
const ADDED = "added";

function tableOf([head, ...rows]: readonly (readonly string[])[]) {
  const lines = [head ?? [], (head ?? []).map(() => "---"), ...rows];
  return lines.map(cells => `| ${cells.join(" | ")} |`).join("\n");
}

function editionOf(proposal: string) {
  return finishedProposals.find(({ name }) => name === proposal)?.edition ?? 0;
}

function syntaxTable() {
  const rows = syntaxSamples.filter(({ edition }) => edition >= FIRST_EDITION)
    .toSorted((first, second) => second.edition - first.edition)
    .map(({ name, edition }) => [name, `ES${edition}`]);
  return tableOf([["Syntax", "Edition"], ...rows]);
}

function builtInsTable(engines: readonly Engine[]) {
  const added = new Set(builtIns().map(({ owner, name }) => `${owner}.${name}`));
  const rows = builtInProposals.filter(({ proposal }) => editionOf(proposal) >= FIRST_EDITION)
    .map(({ proposal, paths }) => {
      const answers = engines.map(({ missing }) => {
        const lacked = paths.filter(name => missing.includes(name));
        if (lacked.length === 0) {
          return "yes";
        }

        return lacked.every(name => added.has(name)) ? ADDED : "no";
      });
      return [paths.map(name => `\`${name}\``).join(", "), `ES${editionOf(proposal)}`, ...answers];
    });
  return tableOf([["Built-in", "Edition", ...engines.map(({ name }) => name)], ...rows]);
}

function withSection({ page, section, table }: {
  readonly page: string;
  readonly section: string;
  readonly table: string;
}) {
  const opening = `<!-- ${section}: written by scripts/javascript/support/update.ts -->\n`;
  const closing = `\n<!-- end of ${section} -->`;
  const start = page.indexOf(opening);
  const end = page.indexOf(closing);
  const isMissing = start < 0 || end < start;
  if (isMissing) {
    throw new Error(`${PAGE_FILE} has no place for the ${section} table`);
  }

  return `${page.slice(0, start + opening.length)}\n${table}\n${page.slice(end)}`;
}

/** The page with its tables as the samples and the engines' answers say. */
export function withTables({ page, engines }: {
  readonly page: string;
  readonly engines: readonly Engine[];
}) {
  return withSection({
    page: withSection({
      page,
      section: Section.SYNTAX,
      table: syntaxTable()
    }),
    section: Section.BUILT_INS,
    table: builtInsTable(engines)
  });
}
