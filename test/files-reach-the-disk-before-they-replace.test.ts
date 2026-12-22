import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";

/**
 * A new copy is renamed over the old one. Without a flush in between, a power cut leaves the new
 * name with empty content: the old copy is gone and the new one never reached the disk.
 */
const USER_DATA = [
  "src/delivery-resume-files/file-repository.ts",
  "src/desktop/main/resume-drafts/draft-file-io.ts",
  "src/desktop/main/mail-connections/mail-connection-file.ts",
  "src/desktop/main/calendar/electron-calendar-link-store.ts",
  "src/desktop/main/sync/device-identity-store.ts",
  "src/desktop/main/agent-task/electron-agent-evidence-store.ts",
];

test("every file that replaces user data is flushed before the rename", async () => {
  for (const path of USER_DATA) {
    const source = await readFile(path, "utf8");
    const writes = [...source.matchAll(/writeFile\(\s*temporary[\s\S]*?\);\r?\n/gu)].map(([text]) => text);
    assert.ok(writes.length > 0, path);
    for (const write of writes) assert.match(write, /flush: true/u, path);
  }
});

test("no other store of the desktop app renames an unflushed copy", async () => {
  const files = (await readdir("src/desktop/main", { recursive: true }))
    .filter((name) => name.endsWith(".ts")).map((name) => join("src/desktop/main", name));
  const open: string[] = [];
  for (const path of files) {
    const source = await readFile(path, "utf8");
    if (!/rename\w*\(\s*temporary/u.test(source)) continue;
    if (!/flush: true|\.sync\(\)/u.test(source)) open.push(path.replaceAll("\\", "/"));
  }
  assert.deepEqual(open, []);
});
