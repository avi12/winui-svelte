import { readFileSync } from "node:fs";
import { z } from "zod";

const WEB_TYPES = new URL("../../../../../web-types.json", import.meta.url);

const webTypesSchema = z.object({
  contributions: z.object({
    html: z.object({
      elements: z.array(
                  z.object({
        attributes: z.array(
                      z.object({
          name: z.string(),
          value: z.object({ type: z.unknown() }).optional()
        })
                    ).optional()
      })
                )
    })
  })
});

/** Every attribute the library's `web-types.json` gives a component, for the tests that check the type tables against it. */
export function webTypesAttributes() {
  const webTypes = webTypesSchema.parse(JSON.parse(readFileSync(WEB_TYPES, "utf8")));
  return webTypes.contributions.html.elements.flatMap(element => element.attributes ?? []);
}
