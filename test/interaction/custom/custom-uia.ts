// What UI Automation says of the peer, read in a process of its own: its apartment and COM
// objects end with it. Argument: the window's handle. Prints JSON.
import { UiaPatternName, withUiaClient } from "#src/automation/index.js";
import { DynCom } from "@microsoft/dynwinrt/com/unsafe";

const MULTITHREADED_APARTMENT = 0;
const WALK_MILLISECONDS = 10_000;

DynCom.initialize(MULTITHREADED_APARTMENT);
const seen = await withUiaClient(client => {
  const root = client.elementFromHandle(BigInt(process.argv[2] ?? "0"));
  if (!root) {
    return null;
  }

  for (const node of client.walk({
    root,
    maxMilliseconds: WALK_MILLISECONDS
  })) {
    const isPeer = node.cached.automationId === "volume";
    if (isPeer) {
      return {
        name: node.cached.name,
        controlType: node.cached.controlType,
        value: node.pattern(UiaPatternName.value)?.value
      };
    }
  }

  return null;
});
process.stdout.write(JSON.stringify(seen), () => process.exit());
