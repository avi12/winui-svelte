using System;
using Microsoft.UI.Xaml.Controls;
using Windows.Foundation;

namespace WinuiSvelte.Dotnet;

/// <summary>A Panel whose measure and arrange are JavaScript's.</summary>
public sealed partial class ScriptPanel : Panel {
  internal Func<string, string>? Measuring {
    get; set;
  }

  internal Func<string, string>? Arranging {
    get; set;
  }

  /// <summary>Measures by asking JavaScript.</summary>
  protected override Size MeasureOverride(Size availableSize) =>
      Measuring is null
          ? default
          : LayoutText.ReadSize(Measuring(LayoutText.Write(availableSize.Width, availableSize.Height)));

  /// <summary>Arranges by asking JavaScript.</summary>
  protected override Size ArrangeOverride(Size finalSize) =>
      Arranging is null
          ? finalSize
          : LayoutText.ReadSize(Arranging(LayoutText.Write(finalSize.Width, finalSize.Height)));
}
