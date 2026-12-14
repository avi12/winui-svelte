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

internal sealed record ControlDescription
{
    public required string Type { get; init; }

    public required string Name { get; init; }

    public required string BaseType { get; init; }

    public required string? ContentProperty { get; init; }

    public required IReadOnlyList<PropertyDescription> Properties { get; init; }

    public required IReadOnlyList<EventDescription> Events { get; init; }
}

internal sealed record PropertyDescription
{
    public required string Name { get; init; }

    public required string Type { get; init; }

    public required bool IsNullable { get; init; }

    public required PropertyKind Kind { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public required IReadOnlyList<string>? Values { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public required bool? IsFlags { get; init; }
}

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
        return JsonSerializer.Serialize(new LibraryDescription(
            library.GetName().Name ?? throw new InvalidOperationException($"{library} has no name"), controls), Options);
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
        return new ControlDescription
        {
            Type = type.FullName ?? throw new InvalidOperationException($"{type} has no full name"),
            Name = type.Name,
            BaseType = (type.BaseType ?? throw new InvalidOperationException($"{type} has no base type")).ToString(),
            ContentProperty = type.GetCustomAttribute<ContentPropertyAttribute>(inherit: true)?.Name,
            Properties = properties,
            Events = events,
        };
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
        return new PropertyDescription
        {
            Name = property.Name,
            Type = type.ToString(),
            IsNullable = underlying is not null || !type.IsValueType,
            Kind = kind,
            Values = isEnum ? Enum.GetNames(type) : null,
            IsFlags = isEnum ? type.IsDefined(typeof(FlagsAttribute), inherit: false) : null,
        };
    }
}
