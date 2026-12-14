using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.UI.Xaml.Markup;

namespace WinuiSvelte.Dotnet;

/// <summary>One provider over the registry, so that libraries loaded later are seen too.</summary>
internal sealed partial class MergedMetadataProvider : IXamlMetadataProvider {
  // Hits only: a miss may be answered by a library loaded later.
  private readonly Dictionary<Type, IXamlType> byType = [];
  private readonly Dictionary<string, IXamlType> byName = new(StringComparer.Ordinal);

  public IXamlType? GetXamlType(Type type) => Find(byType, type, static (provider, key) => provider.GetXamlType(key));

  private int revision;

  public IXamlType? GetXamlType(string fullName) {
    var isStale = revision != MetadataRegistry.Revision;
    if (isStale) {
      revision = MetadataRegistry.Revision;
      byName.Clear();
    }

    return Find(byName, fullName, static (provider, key) => provider.GetXamlType(key));
  }

  public XmlnsDefinition[] GetXmlnsDefinitions() =>
      [.. MetadataRegistry.Providers.SelectMany(provider => provider.GetXmlnsDefinitions() ?? [])];

  private static IXamlType? Find<TKey>(
      Dictionary<TKey, IXamlType> cache, TKey key, Func<IXamlMetadataProvider, TKey, IXamlType?> lookup)
      where TKey : notnull {
    if (cache.TryGetValue(key, out var cached)) {
      return cached;
    }

    foreach (var provider in MetadataRegistry.Providers) {
      var found = lookup(provider, key);
      if (found is not null) {
        cache.Add(key, found);
        return found;
      }
    }

    // XAML's contract for "not mine" is null.
    return null;
  }
}
