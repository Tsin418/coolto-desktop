import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { preventDictionaryDownload } from "../src/desktop/main/spellcheck-offline.js";

function languagesAfterStart(platform: NodeJS.Platform): string[] | undefined {
  const app = new EventEmitter();
  let languages: string[] | undefined;
  preventDictionaryDownload(app as never, platform);
  app.emit("session-created", { setSpellCheckerLanguages: (value: string[]) => { languages = value; } });
  return languages;
}

test("no session downloads a spelling dictionary; macOS keeps its offline checker", () => {
  assert.deepEqual(languagesAfterStart("win32"), []);
  assert.deepEqual(languagesAfterStart("linux"), []);
  assert.equal(languagesAfterStart("darwin"), undefined);
});

test("the main process switches it off before the app is ready", async () => {
  const main = await readFile("src/desktop/main/index.ts", "utf8");
  const call = main.indexOf("\npreventDictionaryDownload(app);");
  assert.ok(call > 0 && call < main.indexOf("\nfunction createWindow"), "call it at the top level of index.ts");
});
