import { propHasLibraryType } from "winui-svelte-ide/editing/prop-types.ts";

/**
 * Whether a prop takes the input type: WinUI's own component lists it (`isOwn`), or TypeScript says the prop of the
 * component the tag names is typed with the one winui-svelte exports.
 */
export async function isTypedProp({ isOwn, inputType, tag, attribute, documentText, documentFile }: {
  isOwn: boolean;
  inputType: string;
  tag: string;
  attribute: string;
  documentText: string;
  documentFile: string;
}) {
  return isOwn || propHasLibraryType({
    tag,
    attribute,
    inputType,
    documentText,
    documentFile
  });
}
