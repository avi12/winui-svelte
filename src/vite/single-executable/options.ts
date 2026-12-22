/** A way to start the executable that runs another entry than the app's own. */
export interface HostMode {
  /** What the first argument starts with, such as `chrome-extension://`: a browser starts its native messaging host as `app.exe chrome-extension://<id>/`. */
  readonly argumentPrefix: string;
  /** The entry that runs for it, by its name in `entries`; it loads nothing of the app's own entry. */
  readonly entry: string;
}

/** How `buildApp` makes the app one executable of its own, started with no arguments. */
export interface ExecutableOptions {
  /** The executable's file name in `outDirectory`, such as `my-app.exe`. */
  readonly fileName: string;
  /**
   * The `node.exe` it is made from (Node 24 or later), as a path from `root`.
   * Its Authenticode signature is checked before it is run or copied; the copy
   * is changed, so it carries no signature: sign it before shipping.
   */
  readonly nodeExecutable: string;
  /** The entry the executable runs, by its name in `entries`; `main` by default. */
  readonly entry?: string;
  /** Other entries the same executable runs, chosen by its first argument. */
  readonly hostModes?: readonly HostMode[];
  /**
   * A Windows application manifest to embed, as a path from `root`. It takes the
   * place of Node's, so its `compatibility` section must declare Windows 10, or
   * Node refuses to start; in a self-contained app it is merged into the one
   * that declares the runtime.
   */
  readonly manifest?: string;
}
