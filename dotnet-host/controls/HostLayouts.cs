using System;
using Microsoft.UI.Xaml.Controls;

namespace WinuiSvelte.Dotnet;

public static partial class Host
{
    /// <summary>Gives a ScriptPanel its measure and arrange.</summary>
    public static void SetPanelLayout(string panel, Func<string, string> measure, Func<string, string> arrange)
    {
        var target = (ScriptPanel)FromPointer(panel);
        target.Measuring = measure;
        target.Arranging = arrange;
    }

    /// <summary>Lays an ItemsRepeater out by the given geometry.</summary>
    public static void SetRepeaterLayout(string repeater, Func<string, string> measure) =>
        ((ItemsRepeater)FromPointer(repeater)).Layout = new ScriptVirtualizingLayout(measure);
}
