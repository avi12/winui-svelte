/** What the window says once it has rendered, for whoever started the example. */
export interface JavascriptReport {
  readonly kind: "javascript";
  /** The text WinUI shows, which came from `note.txt`. */
  readonly text: string | undefined;
  readonly rows: string | undefined;
  readonly sum: number;
  /** Each resource opened and closed, in order. */
  readonly log: readonly string[];
}
