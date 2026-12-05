using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Markup;

namespace WinuiSvelte.Dotnet;

// The shapes of dotnetDescriptionSchema in src/dotnet/contract.ts.
internal sealed record LibraryDescription(string Assembly, IReadOnlyList<ControlDescription> Controls);

internal sealed record ControlDescription(
    string Type,
    string Name,
    string BaseType,
    string? ContentProperty,
    IReadOnlyList<PropertyDescription> Properties,
    IReadOnlyList<EventDescription> Events);

internal sealed record PropertyDescription(
    string Name,
    string Type,
    bool IsNullable,
    PropertyKind Kind,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Values,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? IsFlags);

internal sealed record EventDescription(string Name, string ArgumentsType);

/// <summary>Reads a library's controls by reflection alone: no XAML thread, no Windows App Runtime.</summary>
internal static class Description
{
    private static readonly JsonSerializerOptions Options = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
    };

    internal static string ToJson(Assembly library)
    {
        var controls = library.GetExportedTypes()
            .Where(IsControl)
            .OrderBy(type => type.FullName, StringComparer.Ordinal)
            .Select(Control)
            .ToList();
        return JsonSerializer.Serialize(new LibraryDescription(library.GetName().Name!, controls), Options);
    }

    private static bool IsControl(Type type) =>
        typeof(FrameworkElement).IsAssignableFrom(type)
        && !type.IsAbstract
        && !type.ContainsGenericParameters
        && type.GetConstructor(Type.EmptyTypes) is not null;

    private static ControlDescription Control(Type type)
    {
        var chain = Members.Chain(type, typeof(FrameworkElement)).ToList();
        var properties = chain
            .SelectMany(Members.SettableProperties)
            .DistinctBy(property => property.Name)
            .Select(Property)
            .OfType<PropertyDescription>()
            .ToList();
        var events = chain
            .SelectMany(Members.Events)
            .DistinctBy(@event => @event.Name)
            .Select(@event => Members.ArgumentsType(@event) is { } arguments
                ? new EventDescription(@event.Name, arguments.ToString())
                : null)
            .OfType<EventDescription>()
            .ToList();
        return new ControlDescription(
            type.FullName!,
            type.Name,
            type.BaseType!.ToString(),
            type.GetCustomAttribute<ContentPropertyAttribute>(inherit: true)?.Name,
            properties,
            events);
    }

    private static PropertyDescription? Property(PropertyInfo property)
    {
        var underlying = Nullable.GetUnderlyingType(property.PropertyType);
        var type = underlying ?? property.PropertyType;
        if (Members.KindOf(type) is not { } kind)
        {
            return null;
        }

        var isEnum = kind == PropertyKind.Enum;
        return new PropertyDescription(
            property.Name,
            type.ToString(),
            underlying is not null || !type.IsValueType,
            kind,
            isEnum ? Enum.GetNames(type) : null,
            isEnum ? type.IsDefined(typeof(FlagsAttribute), inherit: false) : null);
    }
}
