import { classifyCss } from "./classify.ts";
import { Verdict } from "./probe.ts";
import { parseArgs } from "node:util";

// What is still open: the CSS features WinUI's CSS refuses without saying why.
//
//   node scripts/css/support/report.ts [prefix ...] [--all]
//
// A prefix is the start of a key (css.properties.border); --all prints the
// refusals that have a reason too.

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    all: {
      type: "boolean"
    }
  }
});
const PREFIXES = positionals.length === 0 ? [""] : positionals;
const RESULTS = PREFIXES.flatMap(prefix => classifyCss({ prefix }));
const OPEN = RESULTS.filter(({ verdict }) => verdict === Verdict.UNEXPLAINED || (values.all === true && verdict === Verdict.UNSUPPORTED));
for (const { key, written, verdict, message } of OPEN) {
  console.log(`${verdict} ${key}  ${written}\n    ${message}`);
}

const supported = RESULTS.filter(({ verdict }) => verdict === Verdict.SUPPORTED).length;
const unexplained = RESULTS.filter(({ verdict }) => verdict === Verdict.UNEXPLAINED).length;
console.log(`${supported} supported, ${RESULTS.length - supported - unexplained} refused with a reason, ${unexplained} open`);
