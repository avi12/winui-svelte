using System;
using System.Buffers;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Text.Json;

namespace WinuiSvelte.Dotnet;

/// <summary>The scalar properties of event arguments, under their .NET names.</summary>
internal static class EventArgumentsJson {
  private const string EMPTY = "{}";
  private static readonly Dictionary<Type, PropertyInfo[]> Scalars = [];

  internal static string Write(object? arguments) {
    var properties = arguments is null ? [] : ScalarsOf(arguments.GetType());
    var isEmpty = properties.Length == 0;
    if (isEmpty) {
      return EMPTY;
    }

    var buffer = new ArrayBufferWriter<byte>();
    using (var writer = new Utf8JsonWriter(buffer)) {
      writer.WriteStartObject();
      foreach (var property in properties) {
        writer.WritePropertyName(property.Name);
        WriteValue(writer, property.GetValue(arguments));
      }

      writer.WriteEndObject();
    }

    return Encoding.UTF8.GetString(buffer.WrittenSpan);
  }

  private static PropertyInfo[] ScalarsOf(Type type) {
    if (Scalars.TryGetValue(type, out var cached)) {
      return cached;
    }

    var found = type.GetProperties(BindingFlags.Public | BindingFlags.Instance)
        .Where(property => property.GetMethod is { IsPublic: true } && property.GetIndexParameters().Length == 0)
        .Where(property => Members.KindOf(Nullable.GetUnderlyingType(property.PropertyType) ?? property.PropertyType)
            is PropertyKind.Boolean or PropertyKind.Number or PropertyKind.String or PropertyKind.Enum)
        .ToArray();
    Scalars.Add(type, found);
    return found;
  }

  private static void WriteValue(Utf8JsonWriter writer, object? value) {
    switch (value) {
      case null:
      case double number when !double.IsFinite(number):
      case float single when !float.IsFinite(single):
        writer.WriteNullValue();
        break;
      case Enum member:
        writer.WriteStringValue(member.ToString());
        break;
      default:
        JsonSerializer.Serialize(writer, value, value.GetType());
        break;
    }
  }
}
