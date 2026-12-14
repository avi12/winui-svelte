import { defineValuePictures } from "intellij-svelte/entrypoints";
import { attributeKindOf, attributeValuesOf } from "winui-svelte-ide/previews/value-kinds/attribute-kinds.ts";
import { valueSvg } from "winui-svelte-ide/previews/value-kinds/value-drawings.ts";
import { valueKindDoc } from "winui-svelte-ide/previews/value-kinds/value-kind-docs.ts";
import { propLinks } from "winui-svelte-ide/symbol-docs/web-types-docs.ts";

// The framework paints a picture in the editor's text color where it says currentColor
const CURRENT_COLOR = "currentColor";

export const values = defineValuePictures({
  filePatterns: ["*.svelte"],
  picture({ tag, attribute, value }) {
    const kind = attributeKindOf({
      tag,
      attribute
    });
    const svg = valueSvg({
      kind,
      value,
      color: CURRENT_COLOR
    });
    const links = propLinks({
      tag,
      name: attribute
    });
    const doc = [valueKindDoc(kind), links.value, links.prop].find(link => link?.url !== undefined);
    const description = attributeValuesOf({
      tag,
      attribute
    }).find(({ name }) => name === value)?.description;
    return {
      ...(svg === undefined ? {} : { svg }),
      ...(description === undefined ? {} : { description }),
      ...(doc === undefined ? {} : {
        url: doc.url,
        label: doc.label
      })
    };
  },
  values: ({ tag, attribute }) =>
    attributeValuesOf({
      tag,
      attribute
    }).map(({ name }) => name)
});
