import { z } from "zod";

// The contract between JavaScript and the C# host, which node-api-dotnet loads
// on the XAML thread. A control crosses it as the address of its ABI pointer,
// in decimal text: no number or bigint marshalling to guess at.

/** The full name of the host's static class, as node-api-dotnet exposes it after `dotnet.load(hostAssembly)`. */
export const DOTNET_HOST_CLASS = "WinuiSvelte.Dotnet.Host";

/**
 * The static methods of the C# host, named as .NET names them. Every call, and
 * every event handler, runs on the XAML thread. A failure throws.
 *
 * A pointer the host returns carries one reference the caller owns
 * (`DynComRawOwnedComPointer.assumeTransferred`). A pointer the caller passes
 * in is borrowed: the host takes its own reference if it keeps the object.
 */
export interface DotnetHost {
  /** `string CreateMetadataProvider()`: an `IXamlMetadataProvider` over WinUI and every library loaded so far or later. */
  CreateMetadataProvider(): string;

  /** `void LoadLibrary(string assemblyPath)`: loads a control library by absolute path; repeating it does nothing. */
  LoadLibrary(assemblyPath: string): void;

  /** `string Describe(string assemblyPath)`: the loaded library's controls, as JSON of `dotnetDescriptionSchema`. */
  Describe(assemblyPath: string): string;

  /** `string Create(string typeName)`: a new control of the full type name; its AddRef'd `IInspectable` pointer. */
  Create(typeName: string): string;

  /**
   * `void SetProperty(string control, string property, string valueJson)`: sets a
   * `boolean`, `number`, `string`, `enum` (member name; flags comma-separated),
   * `converted` (XAML text) or `object` (scalar) property; JSON `null` clears it.
   */
  SetProperty(control: string, property: string, valueJson: string): void;

  /** `void SetElement(string control, string property, string element)`: sets an `element` or `object` property to a control. */
  SetElement(control: string, property: string, element: string): void;

  /**
   * `int Subscribe(string control, string eventName, Action<string> handler)`:
   * the handler receives a JSON object of the event arguments' scalar
   * properties, `{}` when there are none. Returns the subscription's token.
   */
  Subscribe(control: string, eventName: string, handler: (argumentsJson: string) => void): number;

  /**
   * `void SetPanelLayout(string panel, Func<string, string> measure, Func<string, string> arrange)`:
   * both take and return "width,height".
   */
  SetPanelLayout(panel: string, measure: (size: string) => string, arrange: (size: string) => string): void;

  /** `void SetRepeaterLayout(string repeater, Func<string, string> measure)`: see `ScriptVirtualizingLayout`. */
  SetRepeaterLayout(repeater: string, measure: (request: string) => string): void;

  /**
   * `bool ReplaceLibrary(string builtPath)`: puts a rebuilt assembly in place of the loaded
   * library of the same file name; false when none is loaded.
   */
  ReplaceLibrary(builtPath: string): boolean;

  /** `void Unsubscribe(int token)`: ends a subscription; an unknown token does nothing. */
  Unsubscribe(token: number): void;
}

/** What a property of a described control takes. */
export const DOTNET_PROPERTY_KINDS = {
  BOOLEAN: "boolean",
  NUMBER: "number",
  STRING: "string",
  ENUM: "enum",
  CONVERTED: "converted",
  ELEMENT: "element",
  OBJECT: "object"
} as const;

const propertyShape = {
  name: z.string().min(1),
  /** The full .NET type name; for a nullable value type, the underlying one. */
  type: z.string().min(1),
  isNullable: z.boolean()
};

const propertySchema = z.discriminatedUnion("kind", [
  z.strictObject({
    ...propertyShape,
    kind: z.literal(DOTNET_PROPERTY_KINDS.ENUM),
    values: z.array(z.string().min(1)).min(1),
    isFlags: z.boolean()
  }),
  z.strictObject({
    ...propertyShape,
    kind: z.enum([
      DOTNET_PROPERTY_KINDS.BOOLEAN,
      DOTNET_PROPERTY_KINDS.NUMBER,
      DOTNET_PROPERTY_KINDS.STRING,
      DOTNET_PROPERTY_KINDS.CONVERTED,
      DOTNET_PROPERTY_KINDS.ELEMENT,
      DOTNET_PROPERTY_KINDS.OBJECT
    ])
  })
]);

const controlSchema = z.strictObject({
  /** The full type name `Create` takes. */
  type: z.string().min(1),
  /** The simple name, for the component. */
  name: z.string().min(1),
  /** The full name of the direct base type. */
  baseType: z.string().min(1),
  /** The property children go to (`ContentPropertyAttribute`), or null. */
  contentProperty: z.string().min(1).nullable(),
  /** Public settable instance properties, inherited ones included down to, but not including, `FrameworkElement`. */
  properties: z.array(propertySchema),
  /** Public instance events, with the same inheritance cut. */
  events: z.array(
    z.strictObject({
      name: z.string().min(1),
      /** The full type name of the event arguments. */
      argumentsType: z.string().min(1)
    })
  )
});

/** What `Describe` returns, parsed: the library's public, concrete `FrameworkElement` types with a parameterless constructor. */
export const dotnetDescriptionSchema = z.strictObject({
  /** The assembly's simple name. */
  assembly: z.string().min(1),
  controls: z.array(controlSchema)
});
/** The parsed result of `Describe`. */
export type DotnetDescription = z.infer<typeof dotnetDescriptionSchema>;
