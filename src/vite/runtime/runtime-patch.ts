import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { componentSwapEdits, componentSwapFiles } from "./component-swap-edits.ts";

// Svelte's client runtime assumes a browser's events: one argument per
// handler, and a root listener that routes the delegated ones (here every
// event is listened to on its control). WinUI raises
// (sender, args) on the control itself, so the runtime is read with these
// edits, in memory, wherever it is loaded (the Vite plugin, the Node loader).
// A media query has no WinUI to ask, and svelte/motion makes one as it loads,
// before the DOM is installed: it matches nothing, and nothing changes.
// An anchor is matched by its tokens, whatever the whitespace between them
// (Svelte re-indents a function when it wraps it in a block). One that is gone
// fails loudly, naming the file and the Svelte release: it is a release the
// package has not been checked against (`bun run check:svelte-matrix`).

interface Edit {
  readonly from: string;
  readonly to: string;
  /** The edit is for releases that still have the anchor; a release without it needs none. */
  readonly isOptional?: boolean;
  /** The same spot as older releases wrote it, with its own edit; the first anchor found is edited. */
  readonly older?: readonly Omit<Edit, "older">[];
}

// The shape of the edit the source has, newest first.
function shapeIn({ edit, source }: {
  edit: Edit;
  source: string;
}) {
  return [edit, ...edit.older ?? []].find(shape => anchorOf(shape.from).test(source));
}

// A component's new version mounts inside a try: a throw is kept for after
// the branch (see the hmr.js patch below), and the instance is cleared only
// once the new version has mounted.
const GUARDED_MOUNT = [
  "var result;",
  "try {",
  "\tresult = new.target ? new component(anchor, props) : component(anchor, props);",
  "} catch (error) {",
  "\tfailure = error;",
  "\tif (ran) set_should_intro(true);",
  "\treturn;",
  "}",
  "for (var k in instance) delete instance[k];"
].join("\n\t\t\t\t");

/** The edits of one file of Svelte's runtime. */
export interface FilePatch {
  readonly file: string;
  readonly edits: readonly Edit[];
  /**
   * A convenience rather than what the renderer needs: a release whose file
   * lacks an anchor runs unedited, with a warning, instead of failing.
   */
  readonly isBestEffort?: boolean;
}

/**
 * The global (`Symbol.for` of this name) a component's failed hot update is
 * reported to, when one is set (the window's module runner sets it); without
 * it the report is an unhandled rejection.
 */
export const HOT_UPDATE_FAILED = "winui-svelte.hot-update-failed";

const patches: readonly FilePatch[] = [
  {
    file: "reactivity/media-query.js",
    edits: [
      {
        from: "const q = window.matchMedia(final_query);",
        to: "const q = (globalThis.matchMedia ?? globalThis.window?.matchMedia)?.(final_query) ?? { matches: false, addEventListener() {}, removeEventListener() {} };"
      }
    ]
  },
  {
    file: "internal/client/dom/elements/events.js",
    edits: [
      {
        from: "function target_handler(/** @type {Event} */ event) {",
        to: "function target_handler(...args) {"
      },
      {
        from: "handle_event_propagation.call(dom, event);",
        to: ""
      },
      {
        from: "if (options.capture || event[propagation_stopped_at] !== dom) {",
        to: "{",
        // Before 5.58.1.
        older: [
          {
            from: "if (!event.cancelBubble) {",
            to: "{"
          }
        ]
      },
      {
        from: "return handler?.call(this, event);",
        to: "return handler?.apply(this, args);"
      },
      {
        from: "export function handle_event_propagation(event) {",
        to: "export function handle_event_propagation() {}\nfunction unused_handle_event_propagation(event) {"
      },
      {
        from: "(element[event_symbol] ??= {})[event_name] = handler;",
        to: [
          "var listeners = (element[event_symbol] ??= {});",
          "if (listeners[event_name]) element.removeEventListener(event_name, listeners[event_name]);",
          "listeners[event_name] = handler == null ? undefined : create_event(event_name, element, handler);"
        ].join("\n\t")
      }
    ]
  },
  {
    file: "internal/client/render.js",
    edits: [
      {
        from: "var event_handle = (events) => {",
        to: "var event_handle = (events) => { return;"
      },
      {
        from: "for (var event_name of registered_events) {",
        to: "for (var event_name of []) {"
      }
    ]
  },
  {
    file: "internal/client/dom/operations.js",
    edits: [
      {
        from: "document.createElementNS(namespace ?? NAMESPACE_HTML, tag, options)",
        to: "document.createElement(tag)",
        isOptional: true
      }
    ]
  },
  {
    file: "internal/client/dom/elements/attributes.js",
    edits: [
      {
        from: "function handle(evt) {\n\t\t\t\t\tcurrent[key].call(this, evt);",
        to: "function handle(...args) {\n\t\t\t\t\tcurrent[key].apply(this, args);"
      }
    ]
  },
  // A hot update mounts the new version beside the one on screen and removes
  // the old one only once the new one has mounted: a version that throws
  // while mounting (a name the template uses before its import is saved, a
  // class WinUI cannot apply) is taken down, the old one stays, the failure is
  // reported with where it threw, and the next good save swaps as usual.
  {
    file: "internal/client/dev/hmr.js",
    edits: [
      {
        from: "if (component === (component = get(current))) {",
        to: "var previous_component = component;\n\t\t\tif (component === (component = get(current))) {"
      },
      {
        from: [
          "if (effect) {",
          "// @ts-ignore",
          "for (var k in instance) delete instance[k];",
          "destroy_effect(effect);",
          "}",
          "effect = branch(() => {"
        ].join("\n"),
        to: "var previous_effect = effect;\n\t\t\tvar failure = null;\n\t\t\tvar next_effect = branch(() => {"
      },
      {
        from: [
          "var result =",
          "// @ts-expect-error",
          "new.target ? new component(anchor, props) : component(anchor, props);"
        ].join("\n"),
        to: GUARDED_MOUNT,
        // Before 5.54 the result went straight to defineProperties.
        older: [
          {
            from: [
              "Object.defineProperties(",
              "instance,",
              "Object.getOwnPropertyDescriptors(",
              "// @ts-expect-error",
              "new.target ? new component(anchor, props) : component(anchor, props)",
              ")",
              ");"
            ].join("\n"),
            to: `${GUARDED_MOUNT}\n\t\t\t\tif (result) Object.defineProperties(instance, Object.getOwnPropertyDescriptors(result));`
          }
        ]
      },
      {
        // The end of the branch, before the code that forwards its nodes
        // (which Svelte rewrote in 5.57) reads `effect`.
        from: "if (ran) set_should_intro(true);\n});",
        to: [
          "if (ran) set_should_intro(true);",
          "});",
          "if (failure !== null) {",
          "\tdestroy_effect(next_effect);",
          "\tif (!previous_effect) throw failure;",
          "\tcomponent = previous_component;",
          "\tvar report = new Error(`${wrapper[FILENAME] ?? 'a component'}: the new version could not mount, so the one on screen stays until the next save\\n${failure?.stack ?? failure}`);",
          "\treport.stack = report.message;",
          `\tvar report_failure = globalThis[Symbol.for(${JSON.stringify(HOT_UPDATE_FAILED)})];`,
          "\tif (typeof report_failure === 'function') report_failure(report); else Promise.reject(report);",
          "\treturn;",
          "}",
          "if (previous_effect) destroy_effect(previous_effect);",
          "effect = next_effect;"
        ].join("\n\t\t\t")
      }
    ],
    isBestEffort: true
  }
];

const RUNTIME_FOLDER = ["svelte", "src"].join("/");

const REGEXP_SPECIAL = /[.*+?^${}()|[\]\\]/gu;
const WHITESPACE_RUN = /\s+/u;

function anchorOf(text: string) {
  const tokens = text.trim().split(WHITESPACE_RUN).map(token => token.replaceAll(REGEXP_SPECIAL, String.raw`\$&`));
  return new RegExp(tokens.join(String.raw`\s+`), "u");
}

function versionOf(filename: string) {
  const location = filename.replace(/[?#].*$/u, "");
  const file = location.startsWith("file:") ? fileURLToPath(location) : location;
  const folder = file.slice(0, file.lastIndexOf(path.join("svelte", "src")) + "svelte".length);
  try {
    const manifest = z.object({
      version: z.string()
    }).parse(JSON.parse(readFileSync(path.join(folder, "package.json"), "utf8")));
    return manifest.version;
  } catch {
    return "unknown";
  }
}

function isRuntimeFile({ filename, file }: {
  filename: string;
  file: string;
}) {
  const normalized = filename.replaceAll(path.sep, "/").replace(/[?#].*$/u, "");
  return normalized.endsWith(`/${RUNTIME_FOLDER}/${file}`);
}

/**
 * Whether Svelte's client runtime file at `filename` is one the package reads
 * with edits.
 */
export function isPatchedRuntime(filename: string) {
  return patchedRuntimeFiles().some(file => isRuntimeFile({
    filename,
    file
  }));
}

function applyPatch({ filename, source, patch, lost }: {
  filename: string;
  source: string;
  patch: FilePatch;

  /** What a release whose file has another shape goes without. */
  lost: string;
}) {
  let patched = source;
  for (const edit of patch.edits) {
    const shape = shapeIn({
      edit,
      source: patched
    });
    const isSkipped = shape === undefined && edit.isOptional === true;
    if (isSkipped) {
      continue;
    }

    const isUnknownShape = shape === undefined && patch.isBestEffort === true;
    if (isUnknownShape) {
      process.emitWarning(`winui-svelte: Svelte ${versionOf(filename)}'s src/${patch.file} has a shape the package does not know; ${lost}`);
      return source;
    }

    if (shape === undefined) {
      throw new Error(`winui-svelte cannot read Svelte ${versionOf(filename)}: src/${patch.file} no longer has "${edit.from.replaceAll(/\s+/gu, " ")}". This Svelte release is outside the range the package is checked against (see "Svelte versions" in CONTRIBUTING.md); install one inside the peer range, or add the release to the matrix.`);
    }

    patched = patched.replace(anchorOf(shape.from), () => shape.to);
  }

  return patched;
}

/**
 * The runtime file's source with the package's edits applied.
 *
 * @param options - The file's path, its source as Svelte ships it, and, under a dev server whose components keep their state, how the runtime imports `src/dev/component-swap/index`.
 * @returns The edited source.
 * @throws {Error} When an edit's anchor is not in the source.
 */
export function patchSvelteRuntime({ filename, source, swapModule }: {
  filename: string;
  source: string;
  swapModule?: string | undefined;
}) {
  function isPatchOfFile({ file }: FilePatch) {
    return isRuntimeFile({
      filename,
      file
    });
  }

  const patch = patches.find(isPatchOfFile);
  const patched = patch === undefined ? source : applyPatch({
    filename,
    source,
    patch,
    lost: "a component whose hot update fails to mount is not kept on screen"
  });
  const swapPatch = swapModule === undefined ? undefined : componentSwapEdits(swapModule).find(isPatchOfFile);
  // Edits on top of the first ones, so a file those left alone stays as it is
  const isSwappable = swapPatch !== undefined && (patch === undefined || patched !== source);
  return isSwappable ? applyPatch({
    filename,
    source: patched,
    patch: swapPatch,
    lost: "a saved component starts its state over"
  }) : patched;
}

/** The files of Svelte's runtime (relative to its `src` folder) the package reads with edits. */
export function patchedRuntimeFiles() {
  return [...new Set([...patches.map(({ file }) => file), ...componentSwapFiles()])];
}
