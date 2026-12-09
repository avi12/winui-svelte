using System;

namespace WinuiSvelte.Dotnet;

/// <summary>Applies a change in two phases: prepare everything that can fail, then commit what updates the UI.</summary>
internal static class TwoPhaseApply
{
    /// <summary>
    /// Runs <paramref name="prepare"/>; when it throws, nothing was committed and the old state stays in use.
    /// Otherwise runs <paramref name="commit"/> with its result.
    /// </summary>
    internal static bool Run<T>(Func<T> prepare, Action<T> commit)
    {
        T prepared;
        try
        {
            prepared = prepare();
        }
        catch (Exception)
        {
            return false;
        }

        commit(prepared);
        return true;
    }
}
