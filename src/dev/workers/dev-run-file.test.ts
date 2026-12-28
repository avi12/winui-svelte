import { devParts } from "#src/dev/page-scripts/host.js";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { DEV_ENTRIES_ENV, DEV_MODULE_SERVER_ENV, DEV_PAGE_SCRIPTS_ENV } from "#src/dev/attach/dev-variables.js";
import { attachDevRun, devEntrySource, isDevRun } from "./dev-entries.ts";
import { DEV_RUN_FILE_VERSION, devRunFilePath, findDevRun, writeDevRunFile } from "./dev-run-file.ts";

const APP_ID = "@demo/app";
const PIPE = "\\\\.\\pipe\\winui-svelte-dev-test";

function localAppData() {
  const folder = mkdtempSync(path.join(tmpdir(), "winui-dev-run-"));
  return {
    folder,
    environment: {
       LOCALAPPDATA: folder 
    }
  };
}

function writeRaw({ environment, content }: { readonly environment: NodeJS.ProcessEnv; readonly content: unknown }) {
  const file = devRunFilePath({
    appId: APP_ID,
    environment
  });
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(content));
}

// First: the process looks for the file once, on the first read of a dev part
test("a bundle with a baked app id attaches to the dev run its dev server published", () => {
  const { folder, environment } = localAppData();
  const saved = process.env["LOCALAPPDATA"];
  const remove = writeDevRunFile({
    appId: APP_ID,
    config: {
      entries: {
         job: "C:/app/job.ts" 
      },
      moduleServer: PIPE
    },
    environment
  });
  process.env["LOCALAPPDATA"] = folder;
  globalThis.__WINUI_APP_ID__ = APP_ID;
  try {
    assert.equal(process.env[DEV_ENTRIES_ENV], undefined);
    assert.equal(devEntrySource({ name: "job" }), "C:/app/job.ts");
    assert.equal(isDevRun(), true);
    assert.equal(process.env[DEV_MODULE_SERVER_ENV], PIPE);
  } finally {
    remove();
    globalThis.__WINUI_APP_ID__ = undefined;
    process.env["LOCALAPPDATA"] = saved;
    delete process.env[DEV_ENTRIES_ENV];
    delete process.env[DEV_PAGE_SCRIPTS_ENV];
    delete process.env[DEV_MODULE_SERVER_ENV];
    rmSync(folder, { recursive: true });
  }
});

test("the dev run file is JSON under LOCALAPPDATA, named by the app id, and removed by its writer", () => {
  const { folder, environment } = localAppData();
  const remove = writeDevRunFile({
    appId: APP_ID,
    config: {
       pageScripts: {
       overlay: "C:/app/overlay.js" 
    } 
    },
    environment
  });
  const file = path.join(folder, "winui-svelte", "dev", "_demo_app.json");
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), {
    version: DEV_RUN_FILE_VERSION,
    pid: process.pid,
    pageScripts: {
       overlay: "C:/app/overlay.js" 
    }
  });
  assert.deepEqual(
    findDevRun({
    appId: APP_ID,
    environment
  }), {
     pageScripts: {
     overlay: "C:/app/overlay.js" 
  } 
  }
  );
  remove();
  assert.equal(existsSync(file), false);
  assert.equal(
    findDevRun({
    appId: APP_ID,
    environment
  }), undefined
  );
  rmSync(folder, { recursive: true });
});

test("a file whose writer has ended, or of another version, is ignored", () => {
  const { folder, environment } = localAppData();
  const ended = spawnSync(process.execPath, ["-e", ""]).pid;
  writeRaw({
    environment,
    content: {
      version: DEV_RUN_FILE_VERSION,
      pid: ended,
      entries: {}
    }
  });
  assert.equal(
    findDevRun({
    appId: APP_ID,
    environment
  }), undefined
  );
  writeRaw({
    environment,
    content: {
      version: DEV_RUN_FILE_VERSION + 1,
      pid: process.pid,
      entries: {}
    }
  });
  assert.equal(
    findDevRun({
    appId: APP_ID,
    environment
  }), undefined
  );
  rmSync(folder, { recursive: true });
});

test("a writer leaves the file a later dev run wrote", () => {
  const { folder, environment } = localAppData();
  const remove = writeDevRunFile({
    appId: APP_ID,
    config: {},
    environment
  });
  writeRaw({
    environment,
    content: {
      version: DEV_RUN_FILE_VERSION,
      pid: process.ppid
    }
  });
  remove();
  assert.equal(
    existsSync(
                 devRunFilePath({
    appId: APP_ID,
    environment
  })
               ), true
  );
  rmSync(folder, { recursive: true });
});

test("the variables a dev run started the process with win over attachDevRun", () => {
  const first = {
    entries: {
      job: "C:/b.ts"
    }
  };
  const second = {
    entries: {
      job: "C:/c.ts"
    }
  };
  try {
    assert.equal(attachDevRun(first), true);
    assert.equal(devEntrySource({ name: "job" }), "C:/b.ts");
    assert.equal(isDevRun(), true);
    assert.equal(attachDevRun(second), false);
    assert.equal(devEntrySource({ name: "job" }), "C:/b.ts");
  } finally {
    delete process.env[DEV_ENTRIES_ENV];
    delete process.env[DEV_PAGE_SCRIPTS_ENV];
  }
});

test("devParts names the dev run's extension folders, and nothing outside one", () => {
  assert.equal(devParts.extension(), undefined);
  const folders = {
    buildDir: "C:/app/extension/dist",
    installDir: "C:/app/.extension"
  };
  try {
    attachDevRun({ extension: folders });
    assert.deepEqual(devParts.extension(), folders);
  } finally {
    delete process.env[DEV_ENTRIES_ENV];
    delete process.env[DEV_PAGE_SCRIPTS_ENV];
    delete process.env["WINUI_DEV_EXTENSION"];
  }
});

test("a second checkout of an app leaves the live run's file alone, and its exit removes nothing", () => {
  const { environment } = localAppData();
  const file = devRunFilePath({
    appId: APP_ID,
    environment
  });
  // The parent process stands in for the live run of the other checkout
  writeRaw({
    environment,
    content: {
      version: DEV_RUN_FILE_VERSION,
      pid: process.ppid,
      threads: {
         main: "C:/other/main.ts" 
      }
    }
  });
  const remove = writeDevRunFile({
    appId: APP_ID,
    config: {
       threads: {
       main: "C:/mine/main.ts" 
    } 
    },
    environment
  });
  assert.equal(JSON.parse(readFileSync(file, "utf8")).pid, process.ppid);
  remove();
  assert.equal(existsSync(file), true);
});
