using System.Collections.Generic;

namespace WinuiSvelte.Dotnet;

// The shapes of dotnetDescriptionSchema in src/dotnet/contract.ts.
internal sealed record LibraryDescription(string Assembly, IReadOnlyList<ControlDescription> Controls);
