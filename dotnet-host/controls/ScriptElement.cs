using System;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Automation;
using Microsoft.UI.Xaml.Automation.Peers;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Input;
using Windows.System;

namespace WinuiSvelte.Dotnet;

/// <summary>What a screen reader asked the value to become.</summary>
public sealed class ValueRequestedArguments(string value)
{
    public string Value { get; } = value;
}

/// <summary>The arguments of an invoke, which carries nothing.</summary>
public sealed class InvokedArguments;

/// <summary>
/// Content that screen readers see as one control of the given name, role and
/// value, for a widget that draws itself.
/// </summary>
public sealed partial class ScriptElement : ContentControl
{
    private string name = "";
    private string? value;

    public ScriptElement()
    {
        IsTabStop = true;
        UseSystemFocusVisuals = true;
        HorizontalContentAlignment = HorizontalAlignment.Stretch;
        VerticalContentAlignment = VerticalAlignment.Stretch;
    }

    public event EventHandler<InvokedArguments>? Invoked;

    public event EventHandler<ValueRequestedArguments>? ValueRequested;

    public AutomationControlType AccessibleRole { get; set; } = AutomationControlType.Custom;

    public string AccessibleId { get; set; } = "";

    public bool IsInvokable { get; set; }

    public bool IsValueReadOnly { get; set; } = true;

    public string AccessibleName
    {
        get => name;
        set
        {
            var old = name;
            name = value ?? "";
            Announce(AutomationElementIdentifiers.NameProperty, old, name);
        }
    }

    public string? AccessibleValue
    {
        get => value;
        set
        {
            var old = this.value;
            this.value = value;
            Announce(ValuePatternIdentifiers.ValueProperty, old ?? "", value ?? "");
        }
    }

    internal void Invoke() => Invoked?.Invoke(this, new InvokedArguments());

    internal void RequestValue(string requested) =>
        ValueRequested?.Invoke(this, new ValueRequestedArguments(requested));

    protected override AutomationPeer OnCreateAutomationPeer() => new ScriptElementPeer(this);

    protected override void OnKeyDown(KeyRoutedEventArgs args)
    {
        var isInvoke = IsInvokable && args.Key is VirtualKey.Enter or VirtualKey.Space;
        if (isInvoke)
        {
            args.Handled = true;
            Invoke();
        }

        base.OnKeyDown(args);
    }

    private void Announce(AutomationProperty property, string old, string current) =>
        FrameworkElementAutomationPeer.FromElement(this)?.RaisePropertyChangedEvent(property, old, current);
}
