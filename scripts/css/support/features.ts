import { features } from "web-features";
import { z } from "zod";

// The CSS part of the W3C's web-features data: every property, value,
// function, selector and at-rule browsers have, with how widely they do.

const CSS_PREFIX = "css.";
const Baseline = {
  WIDELY: "widely available",
  NEWLY: "newly available",
  LIMITED: "limited"
} as const;
type Baseline = (typeof Baseline)[keyof typeof Baseline];

const featureSchema = z.object({
  kind: z.literal("feature"),
  name: z.string(),
  compat_features: z.array(z.string()).optional(),
  status: z.object({
    baseline: z.union([z.literal("high"), z.literal("low"), z.literal(false)])
  })
});

/** One thing CSS has, by its key in the browsers' compatibility data. */
export interface CssFeature {
  /** `css.properties.width.fit-content`. */
  readonly key: string;
  /** The name of the web feature it belongs to ("Intrinsic sizing"). */
  readonly feature: string;
  readonly baseline: Baseline;
}

function baselineOf(status: "high" | "low" | false) {
  if (status === false) {
    return Baseline.LIMITED;
  }

  return status === "high" ? Baseline.WIDELY : Baseline.NEWLY;
}

/** Every CSS feature of the installed `web-features`, in key order. */
export function cssFeatures() {
  const found = new Map<string, CssFeature>();
  for (const entry of Object.values(features)) {
    const { data } = featureSchema.safeParse(entry);
    for (const key of data?.compat_features ?? []) {
      const isCss = key.startsWith(CSS_PREFIX);
      if (isCss && data !== undefined) {
        found.set(key, {
          key,
          feature: data.name,
          baseline: baselineOf(data.status.baseline)
        });
      }
    }
  }

  return [...found.values()].toSorted((first, second) => first.key.localeCompare(second.key, "en"));
}
