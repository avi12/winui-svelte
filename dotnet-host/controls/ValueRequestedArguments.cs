namespace WinuiSvelte.Dotnet;

/// <summary>What a screen reader asked the value to become.</summary>
public sealed class ValueRequestedArguments(string value) {
  /// <summary>What the value should become.</summary>
  public string Value { get; } = value;
}
