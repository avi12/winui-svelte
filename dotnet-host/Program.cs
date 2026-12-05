using System;
using System.IO;

namespace WinuiSvelte.Dotnet;

/// <summary>The command line: "describe &lt;assemblyPath&gt;" prints the library's description as JSON.</summary>
internal static class Program
{
    private const string DescribeVerb = "describe";
    private const int FailureExitCode = 1;
    private const int UsageExitCode = 2;

    private static int Main(string[] arguments)
    {
        if (arguments is not [DescribeVerb, var assemblyPath])
        {
            Console.Error.WriteLine($"Usage: WinuiSvelte.Host {DescribeVerb} <assemblyPath>");
            return UsageExitCode;
        }

        try
        {
            var path = Path.GetFullPath(assemblyPath);
            Host.LoadLibrary(path);
            using var output = Console.OpenStandardOutput();
            using var writer = new StreamWriter(output);
            writer.WriteLine(Host.Describe(path));
            return 0;
        }
        // The process boundary: whatever failed is reported, with no crash dialog.
        catch (Exception error)
        {
            Console.Error.WriteLine(error);
            return FailureExitCode;
        }
    }
}
