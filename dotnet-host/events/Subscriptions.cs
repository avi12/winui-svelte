using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;

namespace WinuiSvelte.Dotnet;

/// <summary>The live event subscriptions, by token. XAML thread only.</summary>
internal static class Subscriptions {
  private static readonly Dictionary<int, Action> Removals = [];
  private static readonly Dictionary<(Type, string), (EventInfo Event, Type Relay)> Events = [];
  private static int lastToken;

  internal static int Add(object control, string eventName, Action<string> handler) {
    var (@event, relayType) = Find(control.GetType(), eventName);
    var create = relayType.GetMethod(nameof(Relay<object, object>.Create))
        ?? throw new InvalidOperationException($"{relayType} has no Create");
    var relay = create.Invoke(null, [handler])
        ?? throw new InvalidOperationException($"{relayType} could not be created");
    var invoke = relayType.GetMethod(nameof(Relay<object, object>.Handle))
        ?? throw new InvalidOperationException($"{relayType} has no Handle");
    var @delegate = Delegate.CreateDelegate(HandlerType(@event), relay, invoke);
    @event.AddEventHandler(control, @delegate);
    var token = ++lastToken;
    Removals.Add(token, () => @event.RemoveEventHandler(control, @delegate));
    return token;
  }

  internal static void Remove(int token) {
    if (!Removals.Remove(token, out var remove)) {
      return;
    }

    remove();
  }

  private static Type HandlerType(EventInfo @event) =>
      @event.EventHandlerType ?? throw new InvalidOperationException($"{@event.Name} has no handler type");

  private static (EventInfo Event, Type Relay) Find(Type owner, string name) {
    if (Events.TryGetValue((owner, name), out var cached)) {
      return cached;
    }

    var @event = Members.Chain(owner, end: null)
        .SelectMany(Members.Events)
        .FirstOrDefault(candidate => candidate.Name == name && Members.ArgumentsType(candidate) is not null)
        ?? throw new ArgumentException($"{owner} has no event {name}", nameof(name));
    var parameters = (HandlerType(@event).GetMethod(nameof(Action.Invoke))
        ?? throw new InvalidOperationException($"{@event.Name} has no Invoke")).GetParameters();
    var relay = typeof(Relay<,>).MakeGenericType(parameters[0].ParameterType, parameters[1].ParameterType);
    Events.Add((owner, name), (@event, relay));
    return (@event, relay);
  }

  private sealed class Relay<TSender, TArguments>(Action<string> handler) {
    public static Relay<TSender, TArguments> Create(Action<string> handler) => new(handler);

    public void Handle(TSender _, TArguments arguments) => handler(EventArgumentsJson.Write(arguments));
  }
}
