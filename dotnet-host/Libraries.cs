using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.Loader;

namespace WinuiSvelte.Dotnet;

/// <summary>The control libraries loaded by path, and the folders their dependencies come from. XAML thread only.</summary>
internal static class Libraries
{
    private static readonly Assembly HostAssembly = typeof(Libraries).Assembly;

    // The host's own load context, so that a library and the host share one copy of WinUI's types.
    private static readonly AssemblyLoadContext Context =
        AssemblyLoadContext.GetLoadContext(HostAssembly) ?? AssemblyLoadContext.Default;

    private static readonly Dictionary<string, Assembly> ByPath = new(StringComparer.OrdinalIgnoreCase);
    private static readonly HashSet<string> Folders = new(StringComparer.OrdinalIgnoreCase);
    private static readonly HashSet<string> HostReferences =
        HostAssembly.GetReferencedAssemblies().Select(name => name.Name ?? "").ToHashSet(StringComparer.OrdinalIgnoreCase);

    static Libraries()
    {
        Context.Resolving += Resolve;
    }

    internal static void Load(string assemblyPath)
    {
        var path = Normalize(assemblyPath);
        if (ByPath.ContainsKey(path))
        {
            return;
        }

        var folder = Path.GetDirectoryName(path) ?? throw new ArgumentException($"No folder in {path}");
        Folders.Add(folder);
        var library = Context.LoadFromAssemblyPath(path);
        MetadataRegistry.Add(WithDependencies(library, folder));
        ByPath.Add(path, library);
    }

    // A rebuilt library goes in a load context of its own: .NET keeps one assembly per name in each.
    // Not collectible, which CsWinRT's type caches would defeat; the old assembly stays for its instances.
    internal static bool Replace(string builtPath)
    {
        var path = Normalize(builtPath);
        var replaced = ByPath.Keys
            .Where(key => string.Equals(Path.GetFileName(key), Path.GetFileName(path), StringComparison.OrdinalIgnoreCase))
            .ToList();
        var isUnknown = replaced.Count == 0;
        if (isUnknown)
        {
            return false;
        }

        return TwoPhaseApply.Run(
            () => new ReplacementContext(Context).LoadFromAssemblyPath(path),
            library =>
            {
                MetadataRegistry.Replace(library);
                Types.Prefer(library);
                foreach (var key in replaced)
                {
                    ByPath[key] = library;
                }
            });
    }

    internal static Assembly Get(string assemblyPath) =>
        ByPath.TryGetValue(Normalize(assemblyPath), out var library)
            ? library
            : throw new InvalidOperationException($"Call LoadLibrary first: {assemblyPath}");

    private static string Normalize(string assemblyPath) =>
        Path.IsPathFullyQualified(assemblyPath)
            ? Path.GetFullPath(assemblyPath)
            : throw new ArgumentException($"Not an absolute path: {assemblyPath}");

    // A library's metadata provider covers its own types only, so the libraries it brings need theirs too.
    private static List<Assembly> WithDependencies(Assembly library, string folder)
    {
        List<Assembly> found = [library];
        HashSet<string> seen = new(HostReferences, StringComparer.OrdinalIgnoreCase);
        for (var i = 0; i < found.Count; i++)
        {
            foreach (var reference in found[i].GetReferencedAssemblies())
            {
                var isNew = reference.Name is not null && seen.Add(reference.Name);
                var isBeside = isNew && File.Exists(Path.Combine(folder, reference.Name + ".dll"));
                if (isBeside)
                {
                    found.Add(Context.LoadFromAssemblyName(reference));
                }
            }
        }

        return found;
    }

    private static Assembly? Resolve(AssemblyLoadContext context, AssemblyName name)
    {
        var path = Folders.Select(folder => Path.Combine(folder, name.Name + ".dll")).FirstOrDefault(File.Exists);
        return path is null ? null : context.LoadFromAssemblyPath(path);
    }

    // Everything the rebuilt library references is the copy already loaded.
    private sealed class ReplacementContext(AssemblyLoadContext shared) : AssemblyLoadContext
    {
        protected override Assembly Load(AssemblyName name) => shared.LoadFromAssemblyName(name);
    }
}
