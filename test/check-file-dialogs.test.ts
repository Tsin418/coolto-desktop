import assert from "node:assert/strict";
import { mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { answerFileDialogsForChecks } from "../src/desktop/main/check-file-dialogs.js";

const NEEDED = ["user-data-dir", "remote-debugging-port"];

function fakeApp(switches: readonly string[]) {
  return { commandLine: { hasSwitch: (name: string) => switches.includes(name) } };
}

function fakeDialog() {
  const asked: string[] = [];
  return {
    asked,
    showSaveDialog: async (..._args: unknown[]) => { asked.push("save"); return { canceled: true, filePath: "" }; },
    showOpenDialog: async (..._args: unknown[]) => { asked.push("open"); return { canceled: true, filePaths: [] as string[] }; },
  };
}

test("file dialogs stay the system's own unless a check started the app in a profile of its own", async () => {
  const folder = tmpdir();
  for (const [switches, value] of [
    [NEEDED, undefined], [NEEDED, "relative/folder"], [[], folder], [["user-data-dir"], folder], [["remote-debugging-port"], folder],
  ] as const) {
    const dialog = fakeDialog();
    assert.equal(answerFileDialogsForChecks(fakeApp(switches), dialog, { COOLTO_CHECK_DIALOG_FOLDER: value }), false);
    assert.equal((await dialog.showSaveDialog({}, { defaultPath: "a.pdf" })).canceled, true);
    assert.deepEqual(dialog.asked, ["save"]);
  }
});

test("a check gets every saved file in its folder and opens the newest file that fits", async () => {
  const folder = await mkdtemp(join(tmpdir(), "coolto-check-dialogs-"));
  try {
    const dialog = fakeDialog();
    assert.equal(answerFileDialogsForChecks(fakeApp(NEEDED), dialog, { COOLTO_CHECK_DIALOG_FOLDER: folder }), true);
    const pdf = { defaultPath: join(folder, "..", "Documents", "简历.pdf"), filters: [{ name: "PDF", extensions: ["pdf"] }] };
    assert.deepEqual(await dialog.showSaveDialog({}, pdf), { canceled: false, filePath: join(folder, "简历.pdf") });
    assert.deepEqual(await dialog.showSaveDialog(pdf), { canceled: false, filePath: join(folder, "简历.pdf") });

    const json = { filters: [{ name: "Coolto export", extensions: ["json"] }] };
    assert.deepEqual(await dialog.showOpenDialog({}, json), { canceled: true, filePaths: [] });
    for (const [name, age] of [["old.json", 60], ["new.JSON", 30], ["newest.pdf", 0]] as const) {
      await writeFile(join(folder, name), "x");
      const time = Date.now() / 1000 - age;
      await utimes(join(folder, name), time, time);
    }
    assert.deepEqual(await dialog.showOpenDialog({}, json), { canceled: false, filePaths: [join(folder, "new.JSON")] });
    assert.deepEqual(dialog.asked, []);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
