using System.Globalization;
using System.Linq;
using Windows.Foundation;

namespace WinuiSvelte.Dotnet;

/// <summary>Numbers as comma separated invariant text, the form layout values cross to JavaScript in.</summary>
internal static class LayoutText {
  internal static string Write(params double[] values) =>
      string.Join(',', values.Select(value => value.ToString(CultureInfo.InvariantCulture)));

  internal static double[] Read(string text) =>
      [.. text.Split(',').Select(value => double.Parse(value, CultureInfo.InvariantCulture))];

  internal static Size ReadSize(string text) {
    var values = Read(text);
    return new Size(values[0], values[1]);
  }
}
