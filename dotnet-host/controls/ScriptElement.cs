using System;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Automation;
using Microsoft.UI.Xaml.Automation.Peers;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Input;
using Windows.System;

namespace WinuiSvelte.Dotnet;

/// <summary>
/// Content that screen readers see as one control of the given name, role and
/// value, for a widget that draws itself.
/// </summary>
public sealed partial class ScriptElement : ContentControl {
  private string name = "";
  private string? value;

  /// <summary>Makes a focusable element that stretches its content.</summary>
  public ScriptElement() {
    IsTabStop = true;
    UseSystemFocusVisuals = true;
    HorizontalContentAlignment = HorizontalAlignment.Stretch;
    VerticalContentAlignment = VerticalAlignment.Stretch;
  }

  /// <summary>Raised when a screen reader or the keyboard invokes the element.</summary>
  public event EventHandler<InvokedArguments>? Invoked;

  /// <summary>Raised when a screen reader asks for the value to change.</summary>
  public event EventHandler<ValueRequestedArguments>? ValueRequested;

  /// <summary>The control type screen readers announce.</summary>
  public AutomationControlType AccessibleRole { get; set; } = AutomationControlType.Custom;

  /// <summary>The automation id of the element.</summary>
  public string AccessibleId { get; set; } = "";

  /// <summary>Whether screen readers can invoke the element, and Enter and Space do.</summary>
  public bool IsInvokable {
    get; set;
  }

  /// <summary>Whether screen readers may change the value.</summary>
  public bool IsValueReadOnly { get; set; } = true;

  /// <summary>The name screen readers announce; a change is announced.</summary>
  public string AccessibleName {
    get => name;
    set {
      var old = name;
      name = value ?? "";
      Announce(AutomationElementIdentifiers.NameProperty, old, name);
    }
  }

  /// <summary>The value screen readers announce; a change is announced.</summary>
  public string? AccessibleValue {
    get => value;
    set {
      var old = this.value;
      this.value = value;
      Announce(ValuePatternIdentifiers.ValueProperty, old ?? "", value ?? "");
    }
  }

  internal void Invoke() => Invoked?.Invoke(this, new InvokedArguments());

  internal void RequestValue(string requested) =>
      ValueRequested?.Invoke(this, new ValueRequestedArguments(requested));

  /// <summary>Gives the element its leaf automation peer.</summary>
  protected override AutomationPeer OnCreateAutomationPeer() => new ScriptElementPeer(this);

  /// <summary>Invokes the element on Enter or Space when it is invokable.</summary>
  protected override void OnKeyDown(KeyRoutedEventArgs e) {
    var isInvoke = IsInvokable && e.Key is VirtualKey.Enter or VirtualKey.Space;
    if (isInvoke) {
      e.Handled = true;
      Invoke();
    }

    base.OnKeyDown(e);
  }

  private void Announce(AutomationProperty property, string old, string current) =>
      FrameworkElementAutomationPeer.FromElement(this)?.RaisePropertyChangedEvent(property, old, current);
}
