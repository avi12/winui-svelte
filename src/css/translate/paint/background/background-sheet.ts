import { imageSetFile, isAbsoluteAddress, mapUrls } from "#src/css/parse/background/background-image.js";
import { colorOfSystemBrush } from "#src/css/parse/color/system-colors.js";
import { replaceCalls } from "#src/css/parse/syntax/calls.js";
import { parseVariable } from "#src/css/parse/math/values.js";
import { resolveVariable, ResourceKind } from "#src/css/runtime/sheets/resources.js";
import { carriedName } from "#src/css/translate/functions/variables/carried-properties.js";
import type { Translator } from "#src/css/translate/sheet/translator.js";
import type { Declaration } from "#src/css/translate/types.js";
import path from "node:path";

// What the backgrounds of a sheet need of the whole sheet, before its custom
// properties are written in: where a file is, which `var()` of a gradient is a
// resource of WinUI's, and which rule takes an image off again.

const BACKGROUND = "background";
const FILE_PROPERTIES: ReadonlySet<string> = new Set(["mask", "mask-image", "cursor"]);
const GRADIENT_CALL = /(?<![\w-])(?:repeating-)?(?:linear|radial|conic)-gradient\(/giu;
const IMAGE_SET_CALL = /(?<![\w-])(?:-webkit-)?image-set\(/giu;
const VARIABLE_CALL = /(?<![\w-])var\(/giu;
const IMAGE = /(?<![\w-])(?:url|(?:-webkit-)?image-set|[\w-]+-gradient)\(/iu;

function isBackground({ property }: Pick<Declaration, "property">) {
  return property === BACKGROUND || property.startsWith(`${BACKGROUND}-`);
}

// The declarations an image file can be named in, or written into by a custom property.
function readsImages(declaration: Declaration) {
  return isBackground(declaration) || FILE_PROPERTIES.has(declaration.property) || carriedName(declaration) !== null;
}

// A file by its way from the root of the app, which is the same in every sheet;
// of an `image-set()`, the file that is drawn.
function fromRoot({ value, sheet }: {
  value: string;
  sheet: string;
}) {
  function place(url: string) {
    return isAbsoluteAddress(url) ? url : path.posix.join(path.posix.dirname(sheet), url);
  }

  return replaceCalls({
    value: mapUrls({
      value,
      map: place
    }),
    pattern: IMAGE_SET_CALL,
    replace(call) {
      const file = imageSetFile(call);
      const isUnreadable = file === null;
      if (isUnreadable) {
        return null;
      }

      // The addresses written as url() have been placed already
      const address = JSON.stringify(call.includes(`url(${JSON.stringify(file.url)})`) ? file.url : place(file.url));
      return file.density === 1 ? `url(${address})` : `image-set(${address} ${file.density}x)`;
    }
  });
}

// The names the sheet itself gives a value, on `:root` or in a rule.
function declaredNames({ variables, rules }: Translator) {
  return new Set([
    ...variables.map(({ name }) => name),
    ...rules.flatMap(({ declarations }) => declarations.map(declaration => carriedName(declaration) ?? declaration.property))
  ]);
}

// `var(--accent-fill-color-default)` in a gradient is a stop WinUI looks up: a Color by its key.
function withStopResources({ value, translator, declared }: {
  value: string;
  translator: Translator;
  declared: ReadonlySet<string>;
}) {
  function resourceStop(call: string) {
    const name = parseVariable(call)?.name ?? "";
    const isOwn = name === "" || declared.has(name);
    if (isOwn) {
      return null;
    }

    const resolution = resolveVariable({
      catalogue: translator.input.resources,
      name,
      kind: ResourceKind.COLOR
    });
    const key = resolution.isFound ? resolution.key : colorOfSystemBrush(name);
    return key === undefined ? null : `resource(${key})`;
  }

  return replaceCalls({
    value,
    pattern: GRADIENT_CALL,
    replace: gradient => replaceCalls({
      value: gradient,
      pattern: VARIABLE_CALL,
      replace: resourceStop
    })
  });
}

// `background: red` takes an image off, which only a sheet that has one needs to say.
function withoutEarlierImage(declaration: Declaration) {
  const isImageless = declaration.property === BACKGROUND && !IMAGE.test(declaration.value);
  return isImageless ? [{
    ...declaration,
    property: "background-image",
    value: "none"
  } satisfies Declaration, declaration] : [declaration];
}

/** Makes the images of a sheet ones a window can read by themselves. */
export function prepareBackgrounds(translator: Translator) {
  const declared = declaredNames(translator);
  function prepared(value: string) {
    return fromRoot({
      value: withStopResources({
        value,
        translator,
        declared
      }),
      sheet: translator.input.file
    });
  }

  for (const variable of translator.variables) {
    variable.value = prepared(variable.value);
  }

  const hasImage = translator.rules.some(({ declarations }) => declarations.some(declaration => isBackground(declaration) && IMAGE.test(declaration.value)));
  for (const rule of translator.rules) {
    rule.declarations = rule.declarations.flatMap(declaration => {
      const isRead = readsImages(declaration);
      if (!isRead) {
        return [declaration];
      }

      const own = {
        ...declaration,
        value: prepared(declaration.value)
      } satisfies Declaration;
      return hasImage ? withoutEarlierImage(own) : [own];
    });
  }
}
