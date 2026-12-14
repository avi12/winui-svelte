using System;
using System.Buffers;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Text.Json;

namespace WinuiSvelte.Dotnet;

/// <summary>The live event subscriptions, by token. XAML thread only.</summary>
internal static class Subscriptions
{
    private static readonly Dictionary<int, Action> Removals = [];
    private static readonly Dictionary<(Type, string), (EventInfo Event, Type Relay)> Events = [];
    private static int lastToken;

    internal static int Add(object control, string eventName, Action<string> handler)
    {
        var (@event, relayType) = Find(control.GetType(), eventName);
        var relay = Activator.CreateInstance(relayType, handler)
            ?? throw new InvalidOperationException($"{relayType} could not be created");
        var invoke = relayType.GetMethod(nameof(Relay<object, object>.Handle))
            ?? throw new InvalidOperationException($"{relayType} has no Handle");
        var @delegate = Delegate.CreateDelegate(HandlerType(@event), relay, invoke);
        @event.AddEventHandler(control, @delegate);
        var token = ++lastToken;
        Removals.Add(token, () => @event.RemoveEventHandler(control, @delegate));
        return token;
    }

    internal static void Remove(int token)
    {
        if (Removals.Remove(token, out var remove))
        {
            remove();
        }
    }

    private static Type HandlerType(EventInfo @event) =>
        @event.EventHandlerType ?? throw new InvalidOperationException($"{@event.Name} has no handler type");

    private static (EventInfo Event, Type Relay) Find(Type owner, string name)
    {
        if (Events.TryGetValue((owner, name), out var cached))
        {
            return cached;
        }

        var @event = Members.Chain(owner, end: null)
            .SelectMany(Members.Events)
            .FirstOrDefault(candidate => candidate.Name == name && Members.ArgumentsType(candidate) is not null)
            ?? throw new ArgumentException($"{owner} has no event {name}");
        var parameters = (HandlerType(@event).GetMethod(nameof(Action.Invoke))
            ?? throw new InvalidOperationException($"{@event.Name} has no Invoke")).GetParameters();
        var relay = typeof(Relay<,>).MakeGenericType(parameters[0].ParameterType, parameters[1].ParameterType);
        Events.Add((owner, name), (@event, relay));
        return (@event, relay);
    }

    private sealed class Relay<TSender, TArguments>(Action<string> handler)
    {
        public void Handle(TSender sender, TArguments arguments) => handler(EventArgumentsJson.Write(arguments));
    }
}

/// <summary>The scalar properties of event arguments, under their .NET names.</summary>
internal static class EventArgumentsJson
{
    private const string Empty = "{}";
    private static readonly Dictionary<Type, PropertyInfo[]> Scalars = [];

    internal static string Write(object? arguments)
    {
        var properties = arguments is null ? [] : ScalarsOf(arguments.GetType());
        var isEmpty = properties.Length == 0;
        if (isEmpty)
        {
            return Empty;
        }

        var buffer = new ArrayBufferWriter<byte>();
        using (var writer = new Utf8JsonWriter(buffer))
        {
            writer.WriteStartObject();
            foreach (var property in properties)
            {
                writer.WritePropertyName(property.Name);
                WriteValue(writer, property.GetValue(arguments));
            }

            writer.WriteEndObject();
        }

        return Encoding.UTF8.GetString(buffer.WrittenSpan);
    }

    private static PropertyInfo[] ScalarsOf(Type type)
    {
        if (Scalars.TryGetValue(type, out var cached))
        {
            return cached;
        }

        var found = type.GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .Where(property => property.GetMethod is { IsPublic: true } && property.GetIndexParameters().Length == 0)
            .Where(property => Members.KindOf(Nullable.GetUnderlyingType(property.PropertyType) ?? property.PropertyType)
                is PropertyKind.Boolean or PropertyKind.Number or PropertyKind.String or PropertyKind.Enum)
            .ToArray();
        Scalars.Add(type, found);
        return found;
    }

    private static void WriteValue(Utf8JsonWriter writer, object? value)
    {
        switch (value)
        {
            case null:
            case double number when !double.IsFinite(number):
            case float single when !float.IsFinite(single):
                writer.WriteNullValue();
                break;
            case Enum member:
                writer.WriteStringValue(member.ToString());
                break;
            default:
                JsonSerializer.Serialize(writer, value, value.GetType());
                break;
        }
    }
}
