import { ExtensionKind, WidgetSize } from "./extension-kinds.ts";
import { associateFileTypes } from "./shell/file-handlers.ts";
import { z } from "zod";

export { ExtensionKind, WidgetSize };

/** `sparse`: the package is identity only and the app's folder stays outside it. `full`: the app's folder is inside the MSIX. */
export const PackageLayout = {
  SPARSE: "sparse",
  FULL: "full"
} as const;
/** One of `PackageLayout`. */
export type PackageLayout = (typeof PackageLayout)[keyof typeof PackageLayout];

/** The processor architectures a package can name. */
export const PackageArchitecture = {
  X64: "x64",
  ARM64: "arm64"
} as const;
/** One of `PackageArchitecture`. */
export type PackageArchitecture = (typeof PackageArchitecture)[keyof typeof PackageArchitecture];

// Control characters and the two non-characters, which XML 1.0 mostly cannot
// carry, escaped or not.
const XML_TEXT = /^[^\p{Cc}\uFFFE\uFFFF]*$/u;
const text = z.string().min(1).regex(XML_TEXT, "holds a character XML cannot carry");
const fileExtension = z.string().regex(/^\.[a-z0-9_.-]+$/u, "a lowercase extension with its dot");

const comClassSchema = z.strictObject({
  id: z.guid(),
  displayName: text
});

const widgetDefinitionSchema = z.strictObject({
  id: z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/u, "up to 64 letters, digits, underscores, periods or hyphens"),
  displayName: text,
  description: text,
  sizes: z.array(z.enum(WidgetSize)).min(1),
  allowsMultiple: z.boolean(),
  isCustomizable: z.boolean().optional(),
  icon: z.string().min(1).optional(),
  screenshot: z.string().min(1).optional()
});

function fileHandlerSchema<T extends ExtensionKind>(kind: T) {
  return z.strictObject({
    kind: z.literal(kind),
    id: z.guid(),
    fileTypes: z.array(fileExtension).min(1)
  });
}

const extensionSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal(ExtensionKind.PROTOCOL),
    name: z.string().regex(/^[a-z][a-z0-9.+-]{1,38}$/u, "a lowercase URI scheme"),
    displayName: text.optional()
  }),
  z.strictObject({
    kind: z.literal(ExtensionKind.FILE_TYPE),
    name: z.string().regex(/^[a-z0-9._-]+$/u, "a lowercase name"),
    fileTypes: z.array(fileExtension).min(1)
  }),
  z.strictObject({
    kind: z.literal(ExtensionKind.SHARE_TARGET),
    fileTypes: z.array(fileExtension).default([]),
    dataFormats: z.array(text).default([])
  }).refine(({ fileTypes, dataFormats }) => fileTypes.length + dataFormats.length > 0, "a share target needs a file type or a data format"),
  z.strictObject({
    kind: z.literal(ExtensionKind.COM_SERVER),
    displayName: text,
    arguments: text.optional(),
    classes: z.array(comClassSchema).min(1)
  }),
  z.strictObject({
    kind: z.literal(ExtensionKind.EXPLORER_COMMAND),
    id: z.guid(),
    title: text,
    itemTypes: z.array(z.string().regex(/^(\*|Directory|Directory\\Background|\.[a-z0-9_.-]+)$/u, "*, Directory, Directory\\Background or an extension")).min(1).default(["*"])
  }),
  z.strictObject({
    kind: z.literal(ExtensionKind.BACKGROUND_TASK),
    id: z.guid()
  }),
  z.strictObject({
    kind: z.literal(ExtensionKind.WIDGET_PROVIDER),
    id: z.guid(),
    definitions: z.array(widgetDefinitionSchema).min(1)
  }),
  fileHandlerSchema(ExtensionKind.PREVIEW_HANDLER),
  fileHandlerSchema(ExtensionKind.THUMBNAIL_HANDLER)
]);

const extensionsSchema = z.array(extensionSchema).superRefine((extensions, context) => {
  for (const message of associateFileTypes(extensions).problems) {
    context.addIssue({
      code: "custom",
      message
    });
  }
});

export const manifestSchema = z.strictObject({
  identity: z.strictObject({
    name: z.string().regex(/^[A-Za-z0-9.-]{3,50}$/u, "3 to 50 letters, digits, periods or hyphens"),
    publisher: text,
    version: z.string().regex(/^\d{1,5}(\.\d{1,5}){3}$/u, "four numbers, such as 1.0.0.0")
  }),
  displayName: text,
  publisherDisplayName: text,
  description: text.optional(),
  executableName: z.string().regex(/^[^\\/:*?"<>|]+\.exe$/iu, "a file name ending in .exe"),
  parameters: text.optional(),
  applicationId: z.string().regex(/^[A-Za-z][A-Za-z0-9]{0,63}$/u, "letters and digits").default("App"),
  architecture: z.enum(PackageArchitecture),
  layout: z.enum(PackageLayout),
  extensions: extensionsSchema.default([]),
  packageExtensions: z.string().default(""),
  hasSystemAiModels: z.boolean().default(false)
});

/** What an application declares beyond its identity. */
export type ManifestExtension = z.input<typeof extensionSchema>;

/** An extension as validated, defaults filled in. */
export type ParsedExtension = z.output<typeof extensionSchema>;

/** What `appxManifest` writes into the manifest. */
export type ManifestOptions = z.input<typeof manifestSchema>;

const certificateSchema = z.union([
  z.strictObject({
    path: z.string().min(1),
    password: z.string().optional()
  }),
  z.strictObject({ thumbprint: z.string().regex(/^[A-Fa-f0-9]{40}$/u, "40 hexadecimal digits") })
]);

/** A PFX file with its password, or the thumbprint of a certificate already in the user's store. */
export type SigningCertificate = z.infer<typeof certificateSchema>;

const manifestFields = manifestSchema.omit({
  layout: true,
  architecture: true
}).shape;

const DEFAULT_ARCHITECTURE = process.arch === "arm64" ? PackageArchitecture.ARM64 : PackageArchitecture.X64;

export const appSchema = z.strictObject({
  ...manifestFields,
  architecture: manifestSchema.shape.architecture.default(DEFAULT_ARCHITECTURE),
  appDirectory: z.string().min(1),
  logo: z.string().min(1),
  runtimeExecutable: z.string().min(1).default(process.execPath),
  winappExecutable: z.string().min(1).optional()
});

export const packageSchema = z.strictObject({
  ...appSchema.shape,
  layout: manifestSchema.shape.layout.default(PackageLayout.SPARSE),
  packagePath: z.string().min(1),
  certificate: certificateSchema.optional(),
  timestampUrl: z.url().optional()
});

/** What `registerAppIdentity` needs. */
export type AppIdentityOptions = z.input<typeof appSchema> & {
  /** Whether to leave the package unregistered: the exe gets its identity and nothing on the machine changes. */
  readonly isRegistrationSkipped?: boolean;
};

/** What `packageApp` needs. */
export type PackageAppOptions = z.input<typeof packageSchema>;
