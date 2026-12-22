import { runSpike } from "./run-spike.ts";
import { parseArgs } from "node:util";

// `bun run spike:copilot-key --thumbprint <certificate>`: opens a window that
// says what to do with the Copilot key, and prints the answer when it is
// closed. Nothing here presses a key or changes a setting: the person does
// both. `--rehearse` stands in for both, off screen, to try the spike itself.

const { values } = parseArgs({
  options: {
    thumbprint: {
       type: "string" 
    },
    rehearse: {
      type: "boolean",
      default: false
    }
  }
});
console.log("Building and installing the spike; its window opens by itself and says what to do");
const { verdict, logFile, isKeyStillSet } = await runSpike({
  thumbprint: values.thumbprint,
  isRehearsal: values.rehearse
});
console.log(`\n${verdict}\nEverything that was seen: ${logFile}`);

if (isKeyStillSet) {
  console.log("The Copilot key is still set to the spike, which is gone now: choose your app again in Settings");
}
