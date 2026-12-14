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
        private const int GOLDEN_FIXTURE_COUNT = 7;

        private static T Required<T>(T? value, string description) where T : class =>
            value ?? throw new InvalidOperationException($"{description} is missing");

        private static bool IsWithoutContract(DirectoryInfo? folder) =>
            folder is not null && !File.Exists(Path.Combine(folder.FullName, "protocol", "contract.json"));

        private static string RepositoryRoot()
        {
            var folder = new DirectoryInfo(AppContext.BaseDirectory);
            while (IsWithoutContract(folder))
            {
                folder = folder?.Parent;
            }

            return folder?.FullName ?? throw new InvalidOperationException("protocol/contract.json not found");
        }

        public static void Run(Action<bool, string> check)
        {
            var root = RepositoryRoot();
            var contract = Required(JsonNode.Parse(File.ReadAllText(Path.Combine(root, "protocol", "contract.json"))), "the contract");
            var listed = Required(contract["liveEvents"], "liveEvents").AsObject().Select(pair => Required(pair.Value, pair.Key).GetValue<string>()).OrderBy(name => name).ToArray();
            var generated = new[] { Protocol.LiveEvent.Revalidate, Protocol.LiveEvent.Asset, Protocol.LiveEvent.Dotnet, Protocol.LiveEvent.SwapResult }.OrderBy(name => name).ToArray();
            check(listed.SequenceEqual(generated), "the generated C# live events are the contract's");
            check(Required(Required(contract["launcherSwitches"], "launcherSwitches")["APPLY"], "APPLY").GetValue<string>() == Protocol.LauncherSwitch.Apply, "the apply switch is the contract's");

            var files = Directory.GetFiles(Path.Combine(root, "test", "golden"), "*.json");
            check(files.Length == GOLDEN_FIXTURE_COUNT, "all the golden fixtures are found");
            foreach (var file in files)
            {
                var text = File.ReadAllText(file).Trim();
                var node = Required(JsonNode.Parse(text), Path.GetFileName(file));
                check(listed.Contains(Required(node["event"], "event").GetValue<string>()), $"{Path.GetFileName(file)} names a contract event");
                check(node.ToJsonString() == text, $"{Path.GetFileName(file)} round trips unchanged");
            }
        }
    }
}
