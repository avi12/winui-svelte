import { Destination } from "winui-svelte-ide/convert/attribute-rewriter.ts";
import { PreviewFeature } from "winui-svelte-ide/previews/css-previews.ts";
import { Command, Setting } from "./ids.ts";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { z } from "zod";

// What package.json contributes must name what the code registers and reads

const manifest = z
  .object({
    contributes: z.object({
      configuration: z.object({
        properties: z.record(
          z.string(),
          z.object({
            enum: z.array(z.string()).optional(),
            default: z.unknown().optional(),
          }),
        ),
      }),
    }),
  })
  .parse(JSON.parse(readFileSync(path.join(import.meta.dirname, "../package.json"), "utf8")));

test("each command id the code names is declared by one command entrypoint, which the build writes into the manifest", () => {
  const entrypoints = path.join(import.meta.dirname, "../entrypoints");
  const declared = readdirSync(entrypoints)
    .map(file => readFileSync(path.join(entrypoints, file), "utf8"))
    .flatMap(source => [...source.matchAll(/command: Command\.(\w+)/gu)].flatMap(match => match[1] ?? []));
  assert.deepEqual(declared.toSorted((first, second) => first.localeCompare(second)), Object.keys(Command).toSorted((first, second) => first.localeCompare(second)));
});

test("the destination setting offers the destinations the code understands", () => {
  const setting =
    manifest.contributes.configuration.properties[`${Setting.SECTION}.${Setting.DESTINATION}`];
  assert.deepEqual(setting?.enum, Object.values(Destination));
});

test("every setting the code reads is contributed, and the resource hints are on by default", () => {
  for (const setting of [Setting.DESTINATION, Setting.RESOURCE_HINTS]) {
    const key = `${Setting.SECTION}.${setting}`;
    assert.equal(key in manifest.contributes.configuration.properties, true, key);
  }

  const hints =
    manifest.contributes.configuration.properties[`${Setting.SECTION}.${Setting.RESOURCE_HINTS}`];
  assert.equal(hints?.default, true);
});

test("every preview has a setting that is on by default, and the media environment has its own", () => {
  const { properties } = manifest.contributes.configuration;
  for (const feature of Object.values(PreviewFeature)) {
    assert.equal(
      properties[`${Setting.SECTION}.${Setting.PREVIEWS}.${feature}`]?.default,
      true,
      feature,
    );
  }

  for (const setting of ["theme", "reducedMotion", "width", "height"]) {
    assert.equal(`${Setting.SECTION}.${Setting.MEDIA}.${setting}` in properties, true, setting);
  }
});

test("the picture previews are on by default and the remote ones are off", () => {
  const { properties } = manifest.contributes.configuration;
  assert.equal(properties[`${Setting.SECTION}.${Setting.PREVIEWS}.picture`]?.default, true);
  assert.equal(properties[`${Setting.SECTION}.${Setting.PREVIEWS}.remotePictures`]?.default, true);
});

test("the library's CSS data ships as the css.customData, so a .css file needs no setting", () => {
  const { css } = z
    .object({ contributes: z.object({ css: z.object({ customData: z.array(z.string()) }) }) })
    .parse(
      JSON.parse(readFileSync(path.join(import.meta.dirname, "..", "package.json"), "utf8")),
    ).contributes;
  assert.deepEqual(css.customData, ["./assets/vscode-css-data.json"]);
  assert.match(
    readFileSync(path.join(import.meta.dirname, "..", "scripts", "copy-css-data.ts"), "utf8"),
    /vscode-css-data\.json/u,
  );
});
