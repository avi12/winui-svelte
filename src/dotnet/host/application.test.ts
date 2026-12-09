import { installDotnetApplication } from "#src/dotnet/host/application.js";
import { takeApplicationCreator } from "#src/window/application/application-seam.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// Making the Application needs a XAML thread: only the seam is checked here.
test("replaces the creator until the Application is being made", () => {
  const options = {
    createProviderAddress: () => assert.fail("asked before the Application is made"),
    resourcePriPath: undefined
  };
  assert.equal(installDotnetApplication(options), true);
  assert.notEqual(takeApplicationCreator(), undefined);
  assert.equal(installDotnetApplication(options), false);
});
