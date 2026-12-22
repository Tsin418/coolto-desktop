import assert from "node:assert/strict";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import type { SyncEntityType } from "../src/sync/types.js";
import { syncScopeKey } from "../src/privacy/local-scope.js";
import {
  API, closeWorkspaces, exportWorkspace, fillWorkspace, openWorkspace, restoreFrom,
} from "./support/data-restore-workspace.js";

const { app } = await import("electron");
const main = "../src/desktop/main/";
const { countUnreadable } = await import(`${main}recovery/unreadable-records.js`) as
  typeof import("../src/desktop/main/recovery/unreadable-records.js");
const { ApplicationSyncStore } = await import(`${main}application-library/application-sync-store.js`) as
  typeof import("../src/desktop/main/application-library/application-sync-store.js");
const { ExperienceSyncStore } = await import(`${main}experience-library/experience-sync-store.js`) as
  typeof import("../src/desktop/main/experience-library/experience-sync-store.js");
const { InterviewSyncStore } = await import(`${main}tracker/interview-sync-store.js`) as
  typeof import("../src/desktop/main/tracker/interview-sync-store.js");
const { JdSyncStore } = await import(`${main}jd-library/jd-sync-store.js`) as
  typeof import("../src/desktop/main/jd-library/jd-sync-store.js");
const { NoteSyncStore } = await import(`${main}tracker/note-sync-store.js`) as
  typeof import("../src/desktop/main/tracker/note-sync-store.js");
const { PreferenceSyncStore } = await import(`${main}preference/preference-sync-store.js`) as
  typeof import("../src/desktop/main/preference/preference-sync-store.js");
const { ReminderSyncStore } = await import(`${main}tracker/reminder-sync-store.js`) as
  typeof import("../src/desktop/main/tracker/reminder-sync-store.js");
const { ResumeSyncStore } = await import(`${main}resume-library/resume-sync-store.js`) as
  typeof import("../src/desktop/main/resume-library/resume-sync-store.js");

test.after(closeWorkspaces);

type Space = Awaited<ReturnType<typeof openWorkspace>>;
const nothing = async (): Promise<void> => undefined;
const quiet = (): undefined => undefined;

/** One damaged copy beside every saved record: `bytes` do not decrypt, `shape` is not a record. */
async function withDamagedCopies(damage: "bytes" | "shape"): Promise<Space> {
  const space = await openWorkspace();
  await fillWorkspace(space);
  const raw = new DatabaseSync(join(app.getPath("userData"), "sync", syncScopeKey(API, space.ownerId), "local-sync.sqlite"));
  const columns = (raw.prepare("SELECT name FROM pragma_table_info('sync_entities')").all() as Array<{ name: string }>)
    .map(({ name }) => name);
  const values = columns.map((name) => name === "entity_id" ? "'damaged-' || entity_type" : name).join(", ");
  raw.exec(`INSERT INTO sync_entities (${columns.join(", ")})
    SELECT ${values} FROM sync_entities WHERE operation <> 'delete' AND entity_type <> 'user_profile' GROUP BY entity_type`);
  if (damage === "bytes") raw.exec("UPDATE sync_entities SET payload = x'00' WHERE entity_id LIKE 'damaged-%'");
  raw.close();
  if (damage === "shape") {
    for (const type of ["experience", "job_description", "resume", "application", "interview_round",
      "application_note", "reminder", "user_preference", "application_status_event"] as SyncEntityType[]) {
      const id = `damaged-${type}`;
      const entity = space.syncStore.getEntity(type, id);
      if (!entity) continue;
      space.syncStore.enqueue({
        operationId: crypto.randomUUID(), entityType: type, entityId: id, action: "update",
        expectedVersion: entity.entityVersion, payload: {}, localPayload: { title: 7 },
      });
    }
  }
  return space;
}

async function lists(space: Space): Promise<Record<string, number>> {
  const store = space.syncStore;
  const applications = new ApplicationSyncStore(store, quiet, nothing);
  return {
    experience: (await new ExperienceSyncStore(store, quiet, nothing).searchExperiences()).items.length,
    job: (await new JdSyncStore(store, quiet, nothing).listJds({ limit: 500, includeArchived: true })).items.length,
    resume: (await new ResumeSyncStore(store, quiet, nothing, nothing).listResumes()).length,
    application: (await applications.listApplications()).items.length,
    choices: (await applications.listReferenceOptions()).resumes.length,
    interview: (await new InterviewSyncStore(store, quiet, nothing).list()).length,
    note: (await new NoteSyncStore(store, quiet, nothing).list()).length,
    reminder: (await new ReminderSyncStore(store, quiet, nothing).list()).length,
    preference: (await new PreferenceSyncStore(space.ownerId, store, quiet, nothing).listAll({ includeDisabled: true })).length,
  };
}

const none = { drafts: async () => 0, conversations: async () => 0, originals: async () => 0 };

for (const damage of ["bytes", "shape"] as const) {
  test(`one damaged record of each kind (${damage}) hides none of the others and is counted`, async () => {
    const whole = await openWorkspace();
    await fillWorkspace(whole);
    assert.deepEqual(await countUnreadable(whole.syncStore, whole.ownerId, none), {});
    const space = await withDamagedCopies(damage);
    const complete = await lists(whole);
    // An experience or a job without its fields is still shown, so that it can be opened or deleted.
    const shown = damage === "shape" ? 1 : 0;
    assert.deepEqual(await lists(space), {
      ...complete, experience: complete.experience! + shown, job: complete.job! + shown,
    });
    const counts = await countUnreadable(space.syncStore, space.ownerId, { ...none, drafts: async () => 2 });
    assert.deepEqual([counts.experience ?? 0, counts.job ?? 0, counts.resume, counts.application, counts.preference, counts.draft],
      [1 - shown, 1 - shown, 1, 1, 1, 2]);
    const found = await new ExperienceSyncStore(space.syncStore, quiet, nothing).searchExperiences();
    assert.equal(found.items.some((item) => item.id === "damaged-experience"), shown === 1);
    assert.ok(counts.applicationDetail! >= 1);
  });
}

test("an unreadable list of original files or of Agent tasks leaves jobs and preferences readable", async () => {
  const { JobAssetReadService } = await import(`${main}job-assets/job-asset-read-service.js`) as
    typeof import("../src/desktop/main/job-assets/job-asset-read-service.js");
  const { syncStore, ownerId, ...space } = await openWorkspace();
  await fillWorkspace({ syncStore, ownerId, ...space });
  const broken = async (): Promise<never> => { throw new Error("unreadable"); };
  const page = await new JobAssetReadService(
    new JdSyncStore(syncStore, quiet, nothing), { list: async () => [] },
    new ApplicationSyncStore(syncStore, quiet, nothing), { list: broken },
  ).get();
  assert.equal(page.jds.length, 1);
  assert.deepEqual(page.deliveryResumeFiles, []);
  const preferences = new PreferenceSyncStore(ownerId, syncStore, quiet, nothing);
  const [view] = await preferences.listViews({ includeDisabled: true }, { usage: broken } as never);
  assert.equal(view!.localUsage, null);
  const counts = await countUnreadable(syncStore, ownerId, { ...none, originals: async () => 2 });
  assert.deepEqual(counts, { originalFile: 2 });
});

test("damaged personal information can be filled in again and restored from an export", async () => {
  const { ProfileSyncStore } = await import(`${main}profile/profile-sync-store.js`) as
    typeof import("../src/desktop/main/profile/profile-sync-store.js");
  const space = await openWorkspace();
  await fillWorkspace(space);
  const { syncStore, ownerId } = space;
  const file = join(app.getPath("userData"), "with-profile.json");
  await exportWorkspace(space, file);
  const name = (await new ProfileSyncStore(ownerId, syncStore, quiet, nothing).getUserProfile()).fullName;
  assert.ok(name);
  const damage = (): void => {
    const raw = new DatabaseSync(join(app.getPath("userData"), "sync", syncScopeKey(API, ownerId), "local-sync.sqlite"));
    raw.exec("UPDATE sync_entities SET payload = x'00' WHERE entity_type = 'user_profile'");
    raw.close();
  };
  damage();
  const profiles = new ProfileSyncStore(ownerId, syncStore, quiet, nothing);
  const blank = await profiles.getUserProfile();
  assert.equal(blank.fullName, null);
  assert.equal((await countUnreadable(syncStore, ownerId, none)).profile, 1, "reading does not write over it");
  await restoreFrom(space, file);
  assert.equal((await profiles.getUserProfile()).fullName, name);
  damage();
  profiles.enqueueUpdate(profiles.currentEntity(), { ...await profiles.getUserProfile(), fullName: "林小禾" });
  assert.equal((await profiles.getUserProfile()).fullName, "林小禾");
  assert.deepEqual(await countUnreadable(syncStore, ownerId, none), {});
});
