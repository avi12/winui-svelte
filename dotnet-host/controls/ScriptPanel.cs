using System;
using System.Globalization;
using System.Linq;
using Microsoft.UI.Xaml.Controls;
using Windows.Foundation;

namespace WinuiSvelte.Dotnet;

/// <summary>Numbers as comma separated invariant text, the form layout values cross to JavaScript in.</summary>
internal static class LayoutText
{
    internal static string Write(params double[] values) =>
        string.Join(',', values.Select(value => value.ToString(CultureInfo.InvariantCulture)));

    internal static double[] Read(string text) =>
        text.Split(',').Select(value => double.Parse(value, CultureInfo.InvariantCulture)).ToArray();

    internal static Size ReadSize(string text)
    {
        var values = Read(text);
        return new Size(values[0], values[1]);
    }
}

/// <summary>A Panel whose measure and arrange are JavaScript's.</summary>
public sealed partial class ScriptPanel : Panel
{
    internal Func<string, string>? Measuring { get; set; }

    internal Func<string, string>? Arranging { get; set; }

    protected override Size MeasureOverride(Size availableSize) =>
        Measuring is null
            ? default
            : LayoutText.ReadSize(Measuring(LayoutText.Write(availableSize.Width, availableSize.Height)));

    protected override Size ArrangeOverride(Size finalSize) =>
        Arranging is null
            ? finalSize
            : LayoutText.ReadSize(Arranging(LayoutText.Write(finalSize.Width, finalSize.Height)));
}
