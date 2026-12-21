import type { ClassModel } from "#scripts/codegen/metadata/model.ts";
import { constructedClasses } from "#scripts/codegen/tables.ts";
import type { TypeName } from "#scripts/codegen/metadata/winmd.ts";
import { kebabCase } from "#src/renderer/tree/markup.js";
import { chain, ITEMS_FOLDER, OVERLAY_FOLDER, sorted, SVELTE_HEADER } from "#scripts/codegen/emit/shared/constants.ts";
import { componentCommentLines } from "#scripts/codegen/emit/shared/docs.ts";
import { holdsItems } from "#scripts/codegen/emit/level/members.ts";
import { slotMarkup } from "#scripts/codegen/emit/level/bodies.ts";
import { sharedRoot } from "#scripts/codegen/emit/level/level.ts";
import { componentBindableNames, hostOf, overlayOf } from "#scripts/codegen/emit/component/hosts.ts";

function hostedPropsType({ name, host, overlay }: {
  name: string;
  host: ReturnType<typeof hostOf>;
  overlay: ReturnType<typeof overlayOf>;
}) {
  const isItemsHosted = host !== undefined;
  if (isItemsHosted) {
    return `${host.props}<Item, ${name}ComponentProps>`;
  }

  const isOverlay = overlay !== undefined;
  return isOverlay ? `${overlay.props}<${name}ComponentProps>` : `${name}ComponentProps`;
}

// An object whose members read and write the component's bindable props, to
// hand to code that cannot reach the props themselves.
function bagOf(keys: string[]) {
  const members = keys.map(
    key => `    get ${key}() {\n      return ${key};\n    },\n    set ${key}(next) {\n      ${key} = next;\n    }`
  );
  return keys.length === 0 ? "{}" : `{\n${members.join(",\n")}\n  }`;
}

function hostConnectLines({ name, host }: {
  name: string;
  host: NonNullable<ReturnType<typeof hostOf>>;
}) {
  return [
    "",
    `  function connect(native: ${name}) {`,
    `    const disconnectProperties = connect${name}(native, rest, bound);`,
    `    const items = ${host.attach};`,
    ...host.hasHandle ? ["    handle = items.handle;"] : [],
    "    return () => {",
    "      items.dispose();",
    "      disconnectProperties();",
    "    };",
    "  }"
  ];
}

function overlayConnectLines({ name, overlay }: {
  name: string;
  overlay: NonNullable<ReturnType<typeof overlayOf>>;
}) {
  return [
    "",
    `  function connect(placed: PlacedControl<${name}>) {`,
    `    const disconnectProperties = connect${name}(placed.control, rest, bound);`,
    `    const overlay = ${overlay.attach}({ placed, props: rest, bound });`,
    "    return () => {",
    "      overlay.dispose();",
    "      disconnectProperties();",
    "    };",
    "  }"
  ];
}

// The classes whose attached properties a snippet of the level fills: the
// renderer sets them through the class's tag.
function attachedSlotOwners(level: ClassModel) {
  const owners = new Map<string, TypeName>();
  for (const attached of chain(level).flatMap(entry => entry.attached.filter(candidate => candidate.isSlot))) {
    owners.set(attached.owner.name, attached.owner);
  }

  return [...owners.values()];
}

// The classes a component registers: its own, the collections it can be an
// item of, and the owners of the attached properties it sets by snippet.
function registeredClasses(level: ClassModel) {
  const classes = [level.type, ...level.registers, ...attachedSlotOwners(level)];
  return new Map(classes.map(type => [type.name, type]));
}

function destructuredProps({ bindables, hasHandle, hasChildren, constructedKeys }: {
  bindables: string[];
  hasHandle: boolean;
  hasChildren: boolean;
  constructedKeys: string[];
}) {
  return [
    ...constructedKeys,
    ...bindables.map(key => `${key} = $bindable()`),
    ...hasHandle ? ["handle = $bindable()"] : [],
    ...hasChildren ? ["children"] : [],
    "class: className",
    "style",
    "...rest"
  ];
}

// Never self-closed: Svelte warns that `<tag />` is ambiguous for an element
// that is not void, which every custom element is.
function elementMarkup({ open, tag, inner }: {
  open: string;
  tag: string;
  inner: string[];
}) {
  const isEmpty = inner.length === 0;
  return isEmpty
    ? `${open}></${tag}>`
    : `${open}>\n${inner.map(line => `  ${line}`).join("\n")}\n</${tag}>`;
}

// The class a component registers in place of its own, made ready from props.
function constructedValue({ type, constructed }: {
  type: TypeName;
  constructed: NonNullable<ReturnType<typeof constructedClasses.get>>;
}) {
  const keys = constructed.keys.map(key => `${key}: untrack(() => ${key})`);
  const xamlName = constructed.isMadeByXaml ? [`xamlName: "${type.name}"`] : [];
  return `${constructed.helper}({ ${[`type: ${type.name}`, ...xamlName, ...keys].join(", ")} })`;
}

function registerControlsLine({ level, registered }: {
  level: ClassModel;
  registered: Map<string, TypeName>;
}) {
  const entries = [...registered.values()].map(type => {
    const isOwn = type === level.type;
    const tag = isOwn ? level.tag : kebabCase(type.name);
    const constructed = isOwn ? constructedClasses.get(type.name) : undefined;
    const value = constructed === undefined ? type.name : constructedValue({
      type,
      constructed
    });
    return `"${tag}": ${value}`;
  });
  return `  registerControls({ ${entries.join(", ")} });`;
}

export function emitComponent(level: ClassModel) {
  const name = level.type.name;
  const host = hostOf(name);
  const isHosted = host !== undefined;
  const hasHandle = isHosted && host.hasHandle;
  const overlay = overlayOf(name);
  const isOverlay = overlay !== undefined;
  const hasChildren = (level.contentProperty !== null || holdsItems(level)) && !isHosted;
  const bindables = componentBindableNames(level);
  const constructed = constructedClasses.get(name);
  const destructured = destructuredProps({
    bindables,
    hasHandle,
    hasChildren,
    constructedKeys: constructed?.keys ?? []
  });
  const bound = bagOf(bindables);
  const connect = isHosted ? "connect(native)" : `connect${name}(native, rest, bound)`;
  // Made once, in the script: the spread is evaluated again whenever a prop
  // changes, and a new attachment there would link the control again.
  const link = isOverlay
    ? `placedControl((placed: PlacedControl<${name}>) => untrack(() => connect(placed)))`
    : `control((native: ${name}) => untrack(() => ${connect}))`;
  const open = `<${level.tag} {...linkedAttributes({ props: rest, link })} class={className} {style}`;
  const inner = slotMarkup({
    level,
    bindables,
    isHosted,
    owned: host?.owned ?? []
  });
  const isSnippetUsed = inner.some(line => line.includes("isSnippet("));
  const markup = elementMarkup({
    open,
    tag: level.tag,
    inner
  });
  const propsType = hostedPropsType({
    name,
    host,
    overlay
  });
  const registered = registeredClasses(level);
  const runtimeNames = [
    "linkedAttributes",
    isOverlay ? "placedControl" : "control",
    ...isSnippetUsed ? ["isSnippet"] : [],
    "registerControls"
  ];
  return `${[
    SVELTE_HEADER,
    ...componentCommentLines(level),
    isHosted ? "<script generics=\"Item\" lang=\"ts\">" : "<script lang=\"ts\">",
    "  import { untrack } from \"svelte\";",
    `  import { ${sorted(registered.keys()).join(", ")} } from "./bindings.ts";`,
    ...isHosted ? [
      `  import { ${host.imports.join(", ")} } from "${ITEMS_FOLDER}/${host.module}";`,
      `  import type { ${host.props} } from "${ITEMS_FOLDER}/items-props.ts";`
    ] : [],
    ...isOverlay ? [
      `  import { ${overlay.attach} } from "${OVERLAY_FOLDER}/overlay-host.svelte.ts";`,
      `  import type { ${overlay.props} } from "${OVERLAY_FOLDER}/overlay-props.ts";`,
      `  import type { PlacedControl } from "${sharedRoot(level)}../runtime.ts";`
    ] : [],
    `  import { ${sorted(runtimeNames).join(", ")} } from "${sharedRoot(level)}../runtime.ts";`,
    ...constructed === undefined ? [] : [`  import { ${constructed.helper} } from "${sharedRoot(level)}../constructed.ts";`],
    `  import type { ${name}ComponentProps } from "./controls/${name}.svelte.ts";`,
    `  import { connect${name} } from "./controls/${name}.svelte.ts";`,
    "",
    `  let { ${destructured.join(", ")} }: ${propsType} = $props();`,
    `  const bound = ${bound};`,
    registerControlsLine({
      level,
      registered
    }),
    ...isHosted ? hostConnectLines({
      name,
      host
    }) : [],
    ...isOverlay ? overlayConnectLines({
      name,
      overlay
    }) : [],
    `  const link = ${link};`,
    "</script>",
    "",
    markup
  ].join("\n")}\n`;
}
