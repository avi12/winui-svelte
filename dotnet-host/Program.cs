using System;
using System.IO;

namespace WinuiSvelte.Dotnet;

/// <summary>The command line: "describe &lt;assemblyPath&gt;" prints the library's description as JSON.</summary>
internal static class Program {
  private const string DESCRIBE_VERB = "describe";
  private const int FAILURE_EXIT_CODE = 1;
  private const int USAGE_EXIT_CODE = 2;

  private static int Main(string[] arguments) {
    if (arguments is not [DESCRIBE_VERB, var assemblyPath]) {
      Console.Error.WriteLine($"Usage: WinuiSvelte.Host {DESCRIBE_VERB} <assemblyPath>");
      return USAGE_EXIT_CODE;
    }

    try {
      var path = Path.GetFullPath(assemblyPath);
      Host.LoadLibrary(path);
      using var output = Console.OpenStandardOutput();
      using var writer = new StreamWriter(output);
      writer.WriteLine(Host.Describe(path));
      return 0;
    }
    // The process boundary: whatever failed is reported, with no crash dialog.
    catch (Exception error) {
      if (error is OutOfMemoryException) {
        throw;
      }

      Console.Error.WriteLine(error);
      return FAILURE_EXIT_CODE;
    }
  }
}
