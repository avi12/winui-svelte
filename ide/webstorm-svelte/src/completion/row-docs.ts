import { scanAttributes } from "winui-svelte-ide/editing/markup-scan.ts";
import { SpotKind } from "winui-svelte-ide/previews/spots.ts";
import { spotKindDoc } from "winui-svelte-ide/previews/value-kinds/value-kind-docs.ts";
import { LEARN_PAGES, learnLabel } from "winui-svelte-ide/symbol-docs/learn-links.ts";
import { propLinks } from "winui-svelte-ide/symbol-docs/web-types-docs.ts";

import { escapeHtml } from "#src/language/markdown-html.ts";
import { componentNameOf } from "winui-svelte-ide/previews/value-kinds/attribute-kinds.ts";

interface DocLink {
  label: string;
  url: string;
}

const FONT_SAMPLE = "Aa Bb Cc 0123";
const ICON_FONT_PAGES = new Map([
  ["Segoe Fluent Icons", LEARN_PAGES.GLYPHS],
  ["Segoe MDL2 Assets", LEARN_PAGES.MDL2_GLYPHS]
]);
const WINUI_DEFAULT_FONT = "Segoe UI Variable";

/** The component and prop of the attribute value the caret is in, or undefined outside one. */
export function valueAttributeAt({ text, offset }: { text: string; offset: number }) {
  const found = scanAttributes(text).find(attribute => attribute.valueStart <= offset && offset <= attribute.valueEnd);
  return found === undefined
    ? undefined
    : {
        component: componentNameOf(found.tag),
        prop: found.attribute
      };
}

function pageOf(url: string) {
  return {
    label: learnLabel(url),
    url
  };
}

/** A row of Learn links under a doc, each once: the value's own pages first, then the prop's. */
export function linksHtml(links: readonly (DocLink | undefined)[]) {
  const seen = new Set<string>();
  const anchors = links.flatMap(link => {
    const isNew = link !== undefined && !seen.has(link.url);
    if (!isNew) {
      return [];
    }

    seen.add(link.url);
    return [`<a href="${escapeHtml(link.url)}">${escapeHtml(link.label)}</a>`];
  });
  return anchors.length === 0 ? "" : `<p>Docs: ${anchors.join(" · ")}</p>`;
}

function propDoc(where: ReturnType<typeof valueAttributeAt>) {
  const prop = where === undefined ? {} : propLinks({
    tag: where.component,
    name: where.prop
  }).prop;
  return prop.url === undefined ? undefined : prop;
}

function roleOf({ isIcon, isDefault }: { isIcon: boolean; isDefault: boolean }) {
  if (isIcon) {
    return "An icon font.";
  }

  return isDefault ? "The WinUI default text font." : "An installed font.";
}

/** The quick documentation of a font row: a sample in the font, what kind of font it is, and its Learn pages. */
export function fontRowDocs({ family, where }: { family: string; where: ReturnType<typeof valueAttributeAt> }) {
  const iconPage = ICON_FONT_PAGES.get(family);
  const isDefault = family === WINUI_DEFAULT_FONT;
  const role = roleOf({
    isIcon: iconPage !== undefined,
    isDefault
  });
  return `<p><b>${escapeHtml(family)}</b></p>`
    + `<p style="font-family: '${escapeHtml(family)}'; font-size: 18px">${FONT_SAMPLE}</p><p>${role}</p>`
    + linksHtml([
      iconPage === undefined ? undefined : pageOf(iconPage),
      isDefault ? pageOf(LEARN_PAGES.TYPOGRAPHY) : undefined,
      spotKindDoc(SpotKind.FONT),
      propDoc(where)
    ]);
}

/** The quick documentation of a glyph or color row: its name, what it stands for, and its Learn pages. */
export function valueRowDocs({ kind, name, detail, where }: {
  kind: SpotKind;
  name: string;
  detail: string;
  where: ReturnType<typeof valueAttributeAt>;
}) {
  return `<p><b>${escapeHtml(name)}</b> ${escapeHtml(detail)}</p>${linksHtml([spotKindDoc(kind), propDoc(where)])}`;
}

/** The quick documentation of an enum value of a prop: its name, what it means, and the enum's and the prop's pages. */
export function enumRowDocs({ name, description, where }: {
  name: string;
  description: string | undefined;
  where: NonNullable<ReturnType<typeof valueAttributeAt>>;
}) {
  const links = propLinks({
    tag: where.component,
    name: where.prop
  });
  const meaning = description === undefined ? "" : ` ${escapeHtml(description)}`;
  return `<p><b>${escapeHtml(name)}</b>${meaning}</p>${linksHtml([
    links.value.url === undefined ? undefined : links.value,
    links.prop.url === undefined ? undefined : links.prop
  ])}`;
}
