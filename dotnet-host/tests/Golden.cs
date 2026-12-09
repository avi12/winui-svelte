using System;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;
using WinuiSvelte.Dotnet;

namespace WinuiSvelte.Dotnet.Tests
{
    /// <summary>Checks the wire fixtures in test/golden against the generated protocol names.</summary>
    internal static class Golden
    {
        private static string RepositoryRoot()
        {
            var folder = new DirectoryInfo(AppContext.BaseDirectory);
            while (folder != null && !File.Exists(Path.Combine(folder.FullName, "protocol", "contract.json")))
            {
                folder = folder.Parent;
            }

            return folder?.FullName ?? throw new InvalidOperationException("protocol/contract.json not found");
        }

        public static void Run(Action<bool, string> check)
        {
            var root = RepositoryRoot();
            var contract = JsonNode.Parse(File.ReadAllText(Path.Combine(root, "protocol", "contract.json")))!;
            var listed = contract["liveEvents"]!.AsObject().Select(pair => pair.Value!.GetValue<string>()).OrderBy(name => name).ToArray();
            var generated = new[] { Protocol.LiveEvent.Revalidate, Protocol.LiveEvent.Asset, Protocol.LiveEvent.Dotnet, Protocol.LiveEvent.SwapResult }.OrderBy(name => name).ToArray();
            check(listed.SequenceEqual(generated), "the generated C# live events are the contract's");
            check(contract["launcherSwitches"]!["APPLY"]!.GetValue<string>() == Protocol.LauncherSwitch.Apply, "the apply switch is the contract's");

            var files = Directory.GetFiles(Path.Combine(root, "test", "golden"), "*.json");
            check(files.Length == 7, "all the golden fixtures are found");
            foreach (var file in files)
            {
                var text = File.ReadAllText(file).Trim();
                var node = JsonNode.Parse(text)!;
                check(listed.Contains(node["event"]!.GetValue<string>()), $"{Path.GetFileName(file)} names a contract event");
                check(node.ToJsonString() == text, $"{Path.GetFileName(file)} round trips unchanged");
            }
        }
    }
}
