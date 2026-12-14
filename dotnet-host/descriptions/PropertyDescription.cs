using System.Collections.Generic;
using System.Text.Json.Serialization;

namespace WinuiSvelte.Dotnet;

internal sealed record PropertyDescription {
  public required string Name {
    get; init;
  }

  public required string Type {
    get; init;
  }

  public required bool IsNullable {
    get; init;
  }

  public required PropertyKind Kind {
    get; init;
  }

  [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
  public required IReadOnlyList<string>? Values {
    get; init;
  }

  [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
  public required bool? IsFlags {
    get; init;
  }
}
