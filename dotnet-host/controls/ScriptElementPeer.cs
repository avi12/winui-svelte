using System.Collections.Generic;
using Microsoft.UI.Xaml.Automation.Peers;
using Microsoft.UI.Xaml.Automation.Provider;

namespace WinuiSvelte.Dotnet;

/// <summary>The UI Automation face of a ScriptElement: a leaf, whatever it draws with.</summary>
internal sealed partial class ScriptElementPeer(ScriptElement element)
    : FrameworkElementAutomationPeer(element), IInvokeProvider, IValueProvider
{
    public bool IsReadOnly => element.IsValueReadOnly;

    public string Value => element.AccessibleValue ?? "";

    public void Invoke() => element.Invoke();

    public void SetValue(string value) => element.RequestValue(value);

    protected override string GetAutomationIdCore() => element.AccessibleId;

    protected override string GetNameCore() => element.AccessibleName;

    protected override string GetClassNameCore() => nameof(ScriptElement);

    protected override AutomationControlType GetAutomationControlTypeCore() => element.AccessibleRole;

    protected override IList<AutomationPeer> GetChildrenCore() => [];

    protected override object GetPatternCore(PatternInterface patternInterface) => patternInterface switch
    {
        PatternInterface.Invoke when element.IsInvokable => this,
        PatternInterface.Value when element.AccessibleValue is not null => this,
        _ => base.GetPatternCore(patternInterface),
    };
}
