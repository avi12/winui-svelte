using System;
using WinuiSvelte.Dotnet;

var failures = 0;
var checks = 0;

void Check(bool isTrue, string name)
{
    checks++;
    if (isTrue)
    {
        return;
    }

    failures++;
    Console.Error.WriteLine($"FAIL: {name}");
}

var state = "old";
var isCommitted = false;
var isApplied = TwoPhaseApply.Run<string>(
    () => throw new InvalidOperationException("phase one"),
    _ =>
    {
        isCommitted = true;
        state = "new";
    });
Check(!isApplied, "a phase one failure reports not applied");
Check(!isCommitted, "a phase one failure leaves phase two unrun");
Check(state == "old", "a phase one failure leaves the state intact");

isApplied = TwoPhaseApply.Run(() => "built", built => state = built);
Check(isApplied, "success reports applied");
Check(state == "built", "phase two receives the phase one result");

WinuiSvelte.Dotnet.Tests.Golden.Run(Check);

Console.WriteLine(failures == 0 ? $"OK: {checks} checks passed" : $"FAILED: {failures} of {checks} checks");
return failures == 0 ? 0 : 1;
