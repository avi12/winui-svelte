import { IDE_DATA_FILE } from "./ide-data.ts";
import { valueKindDoc } from "#ide/shared/src/previews/value-kinds/value-kind-docs.ts";
import { ValueKind } from "#ide/shared/src/previews/value-kinds/value-kind-table.ts";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

// Fetches every distinct Learn URL the generated data links to and fails on one that is not a page. It needs the
// network, so it is not in the unit tests:
//
//   node scripts/ide/check-learn-links.ts

const PAUSE_MS = 400;
const STATUS_OK = 200;
const USER_AGENT = "winui-svelte-link-check";
const URL_PATTERN = /https:\/\/learn\.microsoft\.com\/[^\s"')\]]+/gu;

const LOCALE = /^\/[a-z]{2}-[a-z]{2}(?=\/)/u;

// Learn adds the locale and the view to a page's URL; a page that moved to another path is a missing one
function pathOf(url: string) {
  return new URL(url).pathname.replace(LOCALE, "").toLowerCase();
}

async function statusOf(url: string) {
  const response = await fetch(url, {
    redirect: "follow",
    headers: {
      "user-agent": USER_AGENT
    }
  });
  const isMovedAway = pathOf(response.url) !== pathOf(url);
  return {
    status: response.status,
    moved: isMovedAway ? response.url : undefined
  };
}

const valueUrls = Object.values(ValueKind).flatMap(kind => valueKindDoc(kind)?.url ?? []);
const urls = [...new Set([...readFileSync(IDE_DATA_FILE, "utf8").match(URL_PATTERN) ?? [], ...valueUrls])];
let failures = 0;
for (const url of urls) {
  const { status, moved } = await statusOf(url);
  const isGood = status === STATUS_OK && moved === undefined;
  if (!isGood) {
    failures += 1;
    console.error(`${status} ${url}${moved === undefined ? "" : ` -> ${moved}`}`);
  }

  await delay(PAUSE_MS);
}

console.log(`${urls.length} links, ${failures} bad`);
process.exitCode = failures === 0 ? 0 : 1;
