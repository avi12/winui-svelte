// What the renderer and the components' runtime reach of a component whose
// props the dev server's component swap stands in for (`moving/live-props.ts`):
// such a component goes on while the file that writes it is saved, so the
// props it links its control to may come and go. The props object answers with
// what follows it; without a dev server there is none, and nothing is followed.

/** The property (`Symbol.for` of this name) a component's live props answer with their follower under. */
export const LINK_FOLLOWER = "winui-svelte.dev.link-follower";

/** Mounts a row, so that a saved component finds what is in it. */
export type RowPlacer = <Row>(row: {
  /** What tells the row from the others of its list. */
  readonly key: string;
  readonly mount: () => Row;
}) => Row;

/** Runs a control's link, which returns what undoes it. */
export type LinkAttachment = (node: object) => void | (() => void);

/** What a component's link to its control tells of itself, to be followed through the versions of the file around it. */
export interface LinkFollower {
  /**
   * The `Linker` of the link, whose steps run again, for the new props only,
   * when the component is given props it had not.
   */
  readonly linker: <Linker extends object>(linker: Linker) => Linker;

  /** The props whose presence the control was made by: with other ones it must be made again. */
  readonly madeBy: (keys: readonly string[]) => void;

  /** How the rows of the list being linked are mounted. */
  readonly placeRows: () => RowPlacer;

  /** The link's attachment, followed: the same one for the same link. */
  readonly follow: (options: {
    readonly link: LinkAttachment;
    readonly run: (node: object) => ReturnType<LinkAttachment>;
  }) => LinkAttachment;
}

let current: LinkFollower | undefined;

function isFollower(value: unknown): value is LinkFollower {
  return typeof value === "object" && value !== null && "placeRows" in value;
}

/** What follows the link that runs now; undefined outside a dev server. */
export function linkFollower() {
  return current;
}

// A proxy says what it answers only when it is asked, not by its own keys
function isAsked(props: object): props is Readonly<Record<symbol, unknown>> {
  return typeof props === "object";
}

/**
 * A component's `Linker`, followed under the dev server; the linker itself elsewhere.
 *
 * @param linker - What links the component's control.
 */
export function followedLinker<Linker extends object>(linker: Linker) {
  return current?.linker(linker) ?? linker;
}

/**
 * The attachment that links a component's control, followed under the dev
 * server; the link itself elsewhere.
 *
 * @param options - The component's props, and the attachment that links its control.
 */
export function followedLink({ props, link }: {
  readonly props: object;
  readonly link: LinkAttachment;
}) {
  const follower = isAsked(props) ? props[Symbol.for(LINK_FOLLOWER)] : undefined;
  if (!isFollower(follower)) {
    return link;
  }

  return follower.follow({
    link,
    run(node) {
      const outer = current;
      current = follower;
      try {
        return link(node);
      } finally {
        current = outer;
      }
    }
  });
}
