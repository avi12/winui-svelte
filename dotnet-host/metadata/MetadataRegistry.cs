using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Microsoft.UI.Xaml.Markup;
using Microsoft.UI.Xaml.XamlTypeInfo;

namespace WinuiSvelte.Dotnet;

/// <summary>The XAML metadata providers of WinUI and of every loaded library.</summary>
internal static class MetadataRegistry {
  private static readonly List<Type> Pending = [];
  private static readonly HashSet<Type> Known = [];
  private static List<IXamlMetadataProvider>? providers;

  internal static void Add(IEnumerable<Assembly> assemblies) {
    var found = assemblies
        .SelectMany(assembly => assembly.GetTypes())
        .Where(type => !type.IsAbstract && typeof(IXamlMetadataProvider).IsAssignableFrom(type))
        .Where(type => type.GetConstructor(Type.EmptyTypes) is not null && Known.Add(type));
    Pending.AddRange(found);
  }

  /// <summary>Counts replacements, so that what was cached by name is looked up again.</summary>
  internal static int Revision {
    get; private set;
  }

  // A rebuilt library's types have the old names, so its providers answer first.
  internal static void Replace(Assembly library) {
    var all = Loaded();
    var count = all.Count;
    Add([library]);
    _ = Loaded();
    var added = all.GetRange(count, all.Count - count);
    all.RemoveRange(count, added.Count);
    all.InsertRange(0, added);
    Revision++;
  }

  // Created on first use, which is on the XAML thread; "describe" loads libraries and never gets here.
  internal static IReadOnlyList<IXamlMetadataProvider> Providers => Loaded();

  private static List<IXamlMetadataProvider> Loaded() {
    providers ??= [new XamlControlsXamlMetaDataProvider()];
    foreach (var type in Pending) {
      providers.Add(Activator.CreateInstance(type) as IXamlMetadataProvider
          ?? throw new InvalidOperationException($"{type} could not be created"));
    }

    Pending.Clear();
    return providers;
  }
}
