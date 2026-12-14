using System.Collections.Generic;

namespace WinuiSvelte.Dotnet;

internal sealed record ControlDescription {
  public required string Type {
    get; init;
  }

  public required string Name {
    get; init;
  }

  public required string BaseType {
    get; init;
  }

  public required string? ContentProperty {
    get; init;
  }

  public required IReadOnlyList<PropertyDescription> Properties {
    get; init;
  }

  public required IReadOnlyList<EventDescription> Events {
    get; init;
  }
}
