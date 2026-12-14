using System;
using Microsoft.UI.Xaml.Controls;
using Windows.Foundation;

namespace WinuiSvelte.Dotnet;

/// <summary>
/// An ItemsRepeater layout whose geometry is JavaScript's. It is given
/// "count,width,height,x,y,visibleWidth,visibleHeight" and answers
/// "width,height" of the extent, then ";index,x,y,width,height" per item to show.
/// An item it leaves out is recycled by the repeater.
/// </summary>
internal sealed partial class ScriptVirtualizingLayout(Func<string, string> measuring) : VirtualizingLayout
{
    private const int ITEM_X = 1;
    private const int ITEM_Y = 2;
    private const int ITEM_WIDTH = 3;
    private const int ITEM_HEIGHT = 4;

    private double[][] placed = [];

    protected override Size MeasureOverride(VirtualizingLayoutContext context, Size availableSize)
    {
        var visible = context.RealizationRect;
        var parts = measuring(LayoutText.Write(context.ItemCount, availableSize.Width, availableSize.Height,
            visible.X, visible.Y, visible.Width, visible.Height)).Split(';');
        placed = new double[parts.Length - 1][];
        for (var i = 0; i < placed.Length; i++)
        {
            var item = LayoutText.Read(parts[i + 1]);
            context.GetOrCreateElementAt((int)item[0]).Measure(new Size(item[ITEM_WIDTH], item[ITEM_HEIGHT]));
            placed[i] = item;
        }

        return LayoutText.ReadSize(parts[0]);
    }

    protected override Size ArrangeOverride(VirtualizingLayoutContext context, Size finalSize)
    {
        foreach (var item in placed)
        {
            context.GetOrCreateElementAt((int)item[0]).Arrange(new Rect(item[ITEM_X], item[ITEM_Y], item[ITEM_WIDTH], item[ITEM_HEIGHT]));
        }

        return finalSize;
    }

    protected override void OnItemsChangedCore(VirtualizingLayoutContext context, object source,
        System.Collections.Specialized.NotifyCollectionChangedEventArgs args) => InvalidateMeasure();
}
