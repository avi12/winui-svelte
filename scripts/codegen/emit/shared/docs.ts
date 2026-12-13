import { MemberDocKind } from "#scripts/codegen/documentation/member-doc-kind.ts";
import { descriptionParagraphsOf } from "#scripts/codegen/documentation/member-description.ts";
import type { AttachedModel, ClassModel, DocumentedType } from "#scripts/codegen/metadata/model.ts";
import { chain } from "#scripts/codegen/emit/shared/constants.ts";


// A JSDoc comment of WinUI's own text with a link to the page the text is
// from, or nothing where WinUI has none.
function docLines({ paragraphs, url, indent }: {
  paragraphs: string[];
  url: string;
  indent: string;
}) {
  const isDocumented = paragraphs.length > 0;
  if (!isDocumented) {
    return [];
  }

  return [
    `${indent}/**`,
    ...paragraphs.flatMap(paragraph => [`${indent} * ${paragraph}`, `${indent} *`]),
    `${indent} * @see ${url}`,
    `${indent} */`
  ];
}

// The comment of a property (`P`) or event (`E`) of the level's class, linked
// to the member's own page.
export function memberDocLines({ level, kind, winName, inputType }: {
  level: DocumentedType;
  kind: string;
  winName: string;
  inputType?: string | undefined;
}) {
  const text = level.documentation?.members.get(`${kind}:${winName}`);
  const isDocumented = text !== undefined;
  if (!isDocumented) {
    return [];
  }

  return docLines({
    paragraphs: descriptionParagraphsOf({
      text,
      kind,
      winName,
      inputType
    }),
    url: memberDocsUrlOf({
      type: level.type,
      kind,
      name: winName
    }),
    indent: "  "
  });
}

// The comment of an attached property: its owner's own text for the getter.
export function attachedDocLines(attached: AttachedModel) {
  return docLines({
    paragraphs: descriptionParagraphsOf({ text: attached.documentation }),
    url: memberDocsUrlOf({
      type: attached.owner,
      kind: MemberDocKind.METHOD,
      name: `Get${attached.name}`
    }),
    indent: "  "
  });
}

// What `children` is: the content property of the class that declares one
// (Panel.Children), else the class itself, which is a collection of its items.
export function childrenDocLines(level: ClassModel) {
  const declaring = chain(level).findLast(entry => entry.declaresContent);
  const content = declaring?.contentProperty ?? null;
  const contentText = content === null ? undefined : declaring?.documentation?.members.get(`P:${content}`);
  const hasContentText = declaring !== undefined && content !== null && contentText !== undefined;
  if (hasContentText) {
    return memberDocLines({
      level: declaring,
      kind: MemberDocKind.PROPERTY,
      winName: content
    });
  }

  return docLines({
    paragraphs: descriptionParagraphsOf({ text: level.documentation?.summary ?? undefined }),
    url: docsUrlOf(level.type),
    indent: "  "
  });
}

// What the Svelte language server shows on hover over the component's tag.
export function componentCommentLines(level: ClassModel) {
  const summary = level.documentation?.summary;
  const isDocumented = summary != null;
  return isDocumented ? [`<!-- @component ${summary.replaceAll("-->", "--&gt;")} -->`] : [];
}

export function typeDocLines(level: ClassModel) {
  return docLines({
    paragraphs: descriptionParagraphsOf({ text: level.documentation?.summary ?? undefined }),
    url: docsUrlOf(level.type),
    indent: ""
  });
}

export const OWN_PROPERTY_LIMIT = 8;

export const NAMESPACE_PREFIX = "Microsoft.UI.Xaml.";

const WINUI_DOCS_URL = "https://learn.microsoft.com/windows/windows-app-sdk/api/winrt";

const WIN2D_NAMESPACE = "Microsoft.Graphics.Canvas";

const WIN2D_DOCS_URL = "https://microsoft.github.io/Win2D/WinUI3/html";

// The one prop WinUI has no property for, so no page of its own.
export const ATTACHED_PROP_DOC = [
  "  /**",
  "   * Sets attached properties on the element: an entry `[Owner, \"Property\", value]`",
  "   * calls the owner's static `SetProperty` with the element and the value, and a list of entries sets several.",
  "   */"
].join("\n");

// The Windows.* types live in the UWP reference, which has no Windows App SDK version
const UWP_NAMESPACE = "Windows.";
const UWP_DOCS_URL = "https://learn.microsoft.com/uwp/api";

export function docsUrlOf(type: {
  namespace: string;
  name: string;
}) {
  const isWin2d = type.namespace.startsWith(WIN2D_NAMESPACE);
  if (isWin2d) {
    return `${WIN2D_DOCS_URL}/T_${type.namespace.replaceAll(".", "_")}_${type.name}.htm`;
  }

  const isUwp = type.namespace.startsWith(UWP_NAMESPACE);
  return `${isUwp ? UWP_DOCS_URL : WINUI_DOCS_URL}/${type.namespace}.${type.name}`.toLowerCase();
}

// The page of one member: WinUI's reference has a page for each, named
// type.member; Win2D's reference names it Kind_Namespace_Type_Member.htm.
export function memberDocsUrlOf({ type, kind, name }: {
  type: {
    namespace: string;
    name: string;
  };
  kind: string;
  name: string;
}) {
  const isWin2d = type.namespace.startsWith(WIN2D_NAMESPACE);
  if (isWin2d) {
    return `${WIN2D_DOCS_URL}/${kind}_${type.namespace.replaceAll(".", "_")}_${type.name}_${name}.htm`;
  }

  return `${docsUrlOf(type)}.${name.toLowerCase()}`;
}

export function codeList(names: string[]) {
  return names.map(name => `\`${name}\``).join(", ");
}
