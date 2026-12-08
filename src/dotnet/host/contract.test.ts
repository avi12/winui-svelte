import { dotnetDescriptionSchema } from "./contract.ts";
import description from "#src/dotnet/test-support/describe.json" with { type: "json" };
import { test } from "node:test";

test("the sample description matches the schema", () => {
  dotnetDescriptionSchema.parse(description);
});
