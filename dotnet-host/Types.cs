using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Runtime.Loader;
using Microsoft.UI.Xaml;

namespace WinuiSvelte.Dotnet;

/// <summary>Finds a control type by full name among the loaded assemblies, WinUI's included.</summary>
internal static class Types
{
    private static readonly Dictionary<string, Type> Found = new(StringComparer.Ordinal);

    private static readonly List<Assembly> Preferred = [];

    /// <summary>Looks in <paramref name="assembly"/> before everything loaded earlier.</summary>
    internal static void Prefer(Assembly assembly)
    {
        Preferred.Insert(0, assembly);
        Found.Clear();
    }

    internal static Type Find(string fullName)
    {
        if (Found.TryGetValue(fullName, out var cached))
        {
            return cached;
        }

        var context = AssemblyLoadContext.GetLoadContext(typeof(Types).Assembly) ?? AssemblyLoadContext.Default;
        var type = Preferred
            .Concat(context.Assemblies)
            .Append(typeof(FrameworkElement).Assembly)
            .Select(assembly => assembly.GetType(fullName))
            .FirstOrDefault(candidate => candidate is { IsPublic: true, IsAbstract: false })
            ?? throw new ArgumentException($"No control type {fullName}; is its library loaded?");
        Found.Add(fullName, type);
        return type;
    }
}
