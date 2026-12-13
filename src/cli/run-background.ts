import { pathToFileURL } from "node:url";

const DEV_FLAG = "--dev";
const [file, ...rest] = process.argv.slice(2);
const entry = (await import(pathToFileURL(file ?? "").href)).default;
await entry.main({
  args: rest.filter(argument => argument !== DEV_FLAG),
  isDev: rest.includes(DEV_FLAG)
});
