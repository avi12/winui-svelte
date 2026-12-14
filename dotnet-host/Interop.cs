using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Reflection;
using System.Text.Json;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Markup;
using WinRT;

namespace WinuiSvelte.Dotnet;

/// <summary>
/// What node-api-dotnet exposes to JavaScript (DotnetHost in src/dotnet/contract.ts). XAML thread only.
/// A pointer is the decimal text of an ABI address: returned ones carry a reference the caller owns,
/// passed ones are borrowed.
/// </summary>
public static partial class Host
{
    private sealed record Target(PropertyInfo Property, Type Type, PropertyKind? Kind, DependencyProperty? Dependency);

    private static readonly Dictionary<(Type, string), Target> Targets = [];

    /// <summary>An IXamlMetadataProvider over WinUI and every library loaded so far or later.</summary>
    public static string CreateMetadataProvider() => ToPointer(new MergedMetadataProvider());

    /// <summary>Loads a control library by absolute path; repeating it does nothing.</summary>
    public static void LoadLibrary(string assemblyPath) => Libraries.Load(assemblyPath);

    /// <summary>
    /// Puts a rebuilt assembly in place of the loaded library of the same file name, for controls made
    /// from now on; false when no such library is loaded.
    /// </summary>
    public static bool ReplaceLibrary(string builtPath) => Libraries.Replace(builtPath);

    /// <summary>The loaded library's controls, as JSON.</summary>
    public static string Describe(string assemblyPath) => Description.ToJson(Libraries.Get(assemblyPath));

    /// <summary>A new control of the full type name.</summary>
    public static string Create(string typeName)
    {
        var type = Types.Find(typeName);
        var instance = Activator.CreateInstance(type, BindingFlags.DoNotWrapExceptions | BindingFlags.Public
            | BindingFlags.Instance, binder: null, args: null, culture: null)
            ?? throw new InvalidOperationException($"{type} could not be created");
        return ToPointer(instance);
    }

    /// <summary>Sets a scalar, enum or XAML-text property; JSON null clears it.</summary>
    public static void SetProperty(string control, string property, string valueJson)
    {
        var element = FromPointer(control);
        var target = Find(element.GetType(), property);
        using var document = JsonDocument.Parse(valueJson);
        var value = document.RootElement;
        var isNull = value.ValueKind == JsonValueKind.Null;
        if (isNull)
        {
            Clear(element, target);
            return;
        }

        Write(element, target, Read(target, value));
    }

    /// <summary>Sets an element or object property to a control; the null pointer clears it.</summary>
    public static void SetElement(string control, string property, string element)
    {
        var owner = FromPointer(control);
        var target = Find(owner.GetType(), property);
        var isNone = Parse(element) == 0;
        if (isNone)
        {
            Clear(owner, target);
            return;
        }

        var child = FromPointer(element);
        if (!target.Type.IsInstanceOfType(child))
        {
            throw new ArgumentException($"{property} takes {target.Type}, not {child.GetType()}");
        }

        Write(owner, target, child);
    }

    /// <summary>Calls the handler with the event arguments' scalar properties as JSON; returns a token.</summary>
    public static int Subscribe(string control, string eventName, Action<string> handler) =>
        Subscriptions.Add(FromPointer(control), eventName, handler);

    /// <summary>Ends a subscription; an unknown token does nothing.</summary>
    public static void Unsubscribe(int token) => Subscriptions.Remove(token);

    private static nint Parse(string pointer) => nint.Parse(pointer, NumberStyles.None, CultureInfo.InvariantCulture);

    private static string ToPointer(object value) =>
        MarshalInspectable<object>.FromManaged(value).ToString(CultureInfo.InvariantCulture);

    private static object FromPointer(string pointer)
    {
        var address = Parse(pointer);
        return address == 0
            ? throw new ArgumentException("The null pointer stands for no element")
            : MarshalInspectable<object>.FromAbi(address);
    }

    private static Target Find(Type owner, string name)
    {
        if (Targets.TryGetValue((owner, name), out var cached))
        {
            return cached;
        }

        var property = Members.Chain(owner, end: null)
            .SelectMany(Members.SettableProperties)
            .FirstOrDefault(candidate => candidate.Name == name)
            ?? throw new ArgumentException($"{owner} has no settable property {name}");
        var type = Nullable.GetUnderlyingType(property.PropertyType) ?? property.PropertyType;
        var target = new Target(property, type, Members.KindOf(type), DependencyPropertyOf(owner, name));
        Targets.Add((owner, name), target);
        return target;
    }

    private static DependencyProperty? DependencyPropertyOf(Type owner, string name)
    {
        const BindingFlags Statics = BindingFlags.Public | BindingFlags.Static | BindingFlags.FlattenHierarchy;
        var field = name + "Property";
        return owner.GetProperty(field, Statics)?.GetValue(null) as DependencyProperty
            ?? owner.GetField(field, Statics)?.GetValue(null) as DependencyProperty;
    }

    private static object? Read(Target target, JsonElement value) => target.Kind switch
    {
        PropertyKind.Boolean => value.GetBoolean(),
        PropertyKind.Number => value.Deserialize(target.Type),
        PropertyKind.String => value.GetString(),
        PropertyKind.Enum => Enum.Parse(target.Type, value.GetString() ?? throw new InvalidOperationException($"{target.Property.Name} takes text")),
        PropertyKind.Converted => XamlBindingHelper.ConvertValue(target.Type, value.GetString()),
        PropertyKind.Object => Scalar(value),
        _ => throw new ArgumentException($"{target.Property.Name} ({target.Type}) takes no value, only an element"),
    };

    private static object? Scalar(JsonElement value) => value.ValueKind switch
    {
        JsonValueKind.True or JsonValueKind.False => value.GetBoolean(),
        JsonValueKind.Number => value.GetDouble(),
        JsonValueKind.String => value.GetString(),
        _ => throw new ArgumentException($"Not a scalar: {value.ValueKind}"),
    };

    // Clearing a dependency property restores the style's or the default value.
    private static void Clear(object owner, Target target)
    {
        if ((owner, target.Dependency) is (DependencyObject element, { } dependency))
        {
            element.ClearValue(dependency);
            return;
        }

        var isRequired = target.Property.PropertyType.IsValueType
            && Nullable.GetUnderlyingType(target.Property.PropertyType) is null;
        if (isRequired)
        {
            throw new ArgumentException($"{target.Property.Name} cannot be cleared");
        }

        Write(owner, target, value: null);
    }

    private static void Write(object owner, Target target, object? value) =>
        target.Property.SetValue(owner, value, BindingFlags.DoNotWrapExceptions, binder: null, index: null, culture: null);
}
