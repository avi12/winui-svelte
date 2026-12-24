import { classSamples } from "./class-samples.ts";
import { expressionSamples } from "./expression-samples.ts";
import { moduleSamples } from "./module-samples.ts";
import { statementSamples } from "./statement-samples.ts";

/** Every piece of finished syntax the package is tried with. A new edition is new rows in one of these lists. */
export const syntaxSamples = [...moduleSamples, ...classSamples, ...statementSamples, ...expressionSamples];
