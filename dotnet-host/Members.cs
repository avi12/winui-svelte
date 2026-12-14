using System;
using System.Collections.Frozen;
using System.Collections.Generic;
using System.Reflection;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Media;

namespace WinuiSvelte.Dotnet;

/// <summary>What a property takes; the names, camel-cased, are DOTNET_PROPERTY_KINDS.</summary>
internal enum PropertyKind
{
    Boolean,
    Number,
    String,
    Enum,
    Converted,
    Element,
    Object,
}

/// <summary>One rule for what a type's members are, shared by Describe and the setters.</summary>
internal static class Members
{
    private const int HANDLER_PARAMETER_COUNT = 2;
    private const BindingFlags Declared = BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly;

    private static readonly FrozenSet<Type> Numbers = new[]
    {
        typeof(byte), typeof(sbyte), typeof(short), typeof(ushort), typeof(int), typeof(uint),
        typeof(long), typeof(ulong), typeof(float), typeof(double), typeof(decimal),
    }.ToFrozenSet();

    // Types that XAML reads from attribute text.
    private static readonly FrozenSet<Type> Converted = new[]
    {
        typeof(Thickness), typeof(CornerRadius), typeof(GridLength), typeof(Duration), typeof(TimeSpan),
        typeof(Uri), typeof(Windows.UI.Color), typeof(Windows.UI.Text.FontWeight),
        typeof(Windows.Foundation.Point), typeof(Windows.Foundation.Size), typeof(Windows.Foundation.Rect),
        typeof(Brush), typeof(SolidColorBrush), typeof(FontFamily), typeof(ImageSource), typeof(Geometry),
    }.ToFrozenSet();

    /// <summary>The kind of a property type (the underlying one of a nullable); null when it cannot be set.</summary>
    internal static PropertyKind? KindOf(Type type) => type switch
    {
        _ when type == typeof(bool) => PropertyKind.Boolean,
        _ when type == typeof(string) => PropertyKind.String,
        _ when type == typeof(object) => PropertyKind.Object,
        { IsEnum: true } => PropertyKind.Enum,
        _ when Numbers.Contains(type) => PropertyKind.Number,
        _ when Converted.Contains(type) => PropertyKind.Converted,
        _ when typeof(UIElement).IsAssignableFrom(type) => PropertyKind.Element,
        _ => null,
    };

    /// <summary>The type and its bases, most derived first, stopping before <paramref name="end"/>.</summary>
    internal static IEnumerable<Type> Chain(Type type, Type? end)
    {
        for (var iType = type; iType is not null && iType != end; iType = iType.BaseType)
        {
            yield return iType;
        }
    }

    internal static IEnumerable<PropertyInfo> SettableProperties(Type declaring)
    {
        foreach (var property in declaring.GetProperties(Declared))
        {
            var isSettable = property.SetMethod is { IsPublic: true } && property.GetIndexParameters().Length == 0;
            if (isSettable)
            {
                yield return property;
            }
        }
    }

    internal static IEnumerable<EventInfo> Events(Type declaring) => declaring.GetEvents(Declared);

    /// <summary>The type of the event arguments, for a handler shaped as (sender, arguments).</summary>
    internal static Type? ArgumentsType(EventInfo @event)
    {
        var invoke = @event.EventHandlerType?.GetMethod(nameof(Action.Invoke));
        var parameters = invoke?.GetParameters();
        var isHandler = invoke?.ReturnType == typeof(void) && parameters is { Length: HANDLER_PARAMETER_COUNT };
        return isHandler ? parameters?[1].ParameterType : null;
    }
}
