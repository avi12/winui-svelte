import { Uri } from "vscode";

/**
 * An SVG as a URI that a decoration can draw.
 */
export function imageUri(svg: string) {
  return Uri.parse(`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`);
}
