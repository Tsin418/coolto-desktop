import assert from "node:assert/strict";
import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { scopedDirectories, syncScopeKey } from "../src/privacy/local-scope.js";
import {
  API, closeWorkspaces, exportWorkspace, fillWorkspace, openWorkspace, restoreFrom,
} from "./support/data-restore-workspace.js";

const { app } = await import("electron");
const { countUnreadableOf } = await import("../src/desktop/main/recovery/unreadable-records.js");
test.after(closeWorkspaces);

type Space = Awaited<ReturnType<typeof openWorkspace>>;

/** What a power cut or a bad sector leaves: the names are there, the content is not. */
async function damage(space: Space, where = "1 = 1"): Promise<void> {
  const raw = new DatabaseSync(join(app.getPath("userData"), "sync", syncScopeKey(API, space.ownerId), "local-sync.sqlite"));
  raw.exec(`UPDATE sync_entities SET payload = x'00' WHERE ${where}`);
  raw.close();
}

async function files(space: Space, folder: string): Promise<string[]> {
  const { directory } = scopedDirectories(app.getPath("userData"), folder, API, space.ownerId);
  return (await readdir(directory)).map((name) => join(directory, name));
}

// The notice about records that cannot be read leads to the page with the backup. A backup from
// before the damage has them, so restoring it has to bring them back.
test("a backup brings back what cannot be read any more, and touches nothing else", async () => {
  const space = await openWorkspace();
  const { experience, resume, draft, conversation } = await fillWorkspace(space);
  const file = join(app.getPath("userData"), "before-the-damage.json");
  await exportWorkspace(space, file);
  const kept = (await space.experienceEdits.execute((await space.experienceEdits.prepareCreate({
    category: "project", title: "之后写的", organization: null, content: "备份里没有。", startDate: null, endDate: null, tags: [],
  })).id)).experience;
  await damage(space, `entity_id <> '${kept.id}'`);
  for (const path of [...await files(space, "resume-drafts"), ...await files(space, "conversations")]) await writeFile(path, "");
  const missing = await countUnreadableOf(space.syncStore, API, space.ownerId);
  assert.equal(missing.experience, 1);
  assert.deepEqual([missing.draft, missing.conversation], [1, 1]);

  const counts: any = await restoreFrom(space, file);
  assert.deepEqual(await countUnreadableOf(space.syncStore, API, space.ownerId), {});
  assert.deepEqual(Object.entries(counts).filter(([, count]: any) => count.invalid > 0), []);
  assert.equal((await space.experiences.getExperience(experience.id)).currentRevision.content, experience.currentRevision.content);
  assert.equal((await space.experiences.getExperience(kept.id)).title, "之后写的");
  assert.equal((await space.resumes.getResume(resume.id)).title, resume.title);
  assert.equal((await space.notes.list()).length, 1);
  assert.equal((await space.drafts.get(draft.artifactId)).title, draft.title);
  assert.equal((await space.conversations.get(conversation.id)).messages.length, 2);
});

test("only a file with nothing left in it counts as lost", async () => {
  const { isLostFile } = await import("../src/desktop/main/lost-file.js");
  const folder = app.getPath("userData");
  const written = async (content: string) => {
    const path = join(folder, "stored.bin");
    await writeFile(path, content);
    return isLostFile(path, (bytes) => bytes.toString("utf8"));
  };
  assert.deepEqual([await written(""), await written('{"id":'), await written('{"version":99}')], [true, true, false]);
  assert.equal(await isLostFile(folder, String), false, "what cannot be opened now may be fine later");
  assert.equal(await isLostFile(join(folder, "none"), String), false);
});

test("an unreadable list of original files does not keep the rest of a backup out", async () => {
  const space = await openWorkspace();
  const { experience } = await fillWorkspace(space);
  const file = join(app.getPath("userData"), "with-original.json");
  await exportWorkspace(space, file);
  await damage(space, "entity_type IN ('experience', 'application_status_event')");
  const manifest = (await files(space, "delivery-resume-files")).find((path) => path.endsWith("manifest.coolto"));
  await writeFile(manifest!, "");
  const counts: any = await restoreFrom(space, file);
  assert.equal((await space.experiences.getExperience(experience.id)).title, experience.title);
  assert.equal(counts.delivery_file.invalid, 1);
  // Checked with the renderer project, whose path aliases this one does not know.
  const view: string = "../src/desktop/renderer/src/privacy/data-restore-view.js";
  const { restoreRows } = await import(view);
  const { setLocale } = await import("../src/desktop/renderer/src/i18n/locale.js");
  const text = () => restoreRows([counts.delivery_file], true)[0]!.text;
  assert.equal(text(), "1 项无法恢复：这台电脑上的列表读不出来", "the backup is fine, the list here is not");
  setLocale("en-US");
  assert.equal(text(), "1 cannot be restored: the list on this computer is unreadable");
  setLocale("zh-CN");
  assert.deepEqual(await countUnreadableOf(space.syncStore, API, space.ownerId), { originalFile: 1 });
});
