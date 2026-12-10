import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import test, { after } from "node:test";

import type { SyncEntityType } from "../src/sync/types.js";
import type { ApplicationSyncStore as AppStore } from "../src/desktop/main/application-library/application-sync-store.js";
import type { LocalSyncStore as Store } from "../src/desktop/main/sync/local-sync-store.js";
import type { EnqueueMutation } from "../src/desktop/main/sync/local-sync-types.js";

type AppStorage = ConstructorParameters<typeof AppStore>[0];

// Real LocalSyncStore (SQLite + codec) with only the Electron surface stubbed.
const userData = await mkdtemp(join(tmpdir(), "coolto-tracker-cascade-"));
(globalThis as Record<string, unknown>).__trackerCascadeElectron = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
};
const stubUrl = `data:text/javascript,${encodeURIComponent(
  "const s = globalThis.__trackerCascadeElectron; export const app = s.app; export const safeStorage = s.safeStorage; export default s;",
)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { LocalSyncStore } = await import("../src/desktop/main/sync/local-sync-store.js");
const { ApplicationSyncStore } = await import(
  "../src/desktop/main/application-library/application-sync-store.js"
);
const { InterviewSyncStore } = await import("../src/desktop/main/tracker/interview-sync-store.js");
const { NoteSyncStore } = await import("../src/desktop/main/tracker/note-sync-store.js");
const { ReminderSyncStore } = await import("../src/desktop/main/tracker/reminder-sync-store.js");
const { StatusEventReader } = await import("../src/desktop/main/tracker/status-event-reader.js");
const { ApplicationTrackerDetailService } = await import(
  "../src/desktop/main/tracker/application-tracker-detail-service.js"
);

after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

const CHILD_TYPES: SyncEntityType[] = ["interview_round", "application_note", "reminder"];
const interviewInput = {
  roundNumber: 1, interviewType: "video" as const, scheduledAt: "2026-12-12T02:00:00.000Z",
  timezone: "Asia/Shanghai", durationMinutes: 60, status: "scheduled" as const,
};

async function world(wrap = (store: Store): AppStorage => store) {
  const store: Store = await LocalSyncStore.open(
    "local://desktop", `user-${Math.random().toString(16).slice(2)}`,
  );
  const noop = () => undefined;
  const ready = async () => undefined;
  const applications = new ApplicationSyncStore(wrap(store), noop, ready);
  const interviews = new InterviewSyncStore(store, noop, ready);
  const notes = new NoteSyncStore(store, noop, ready);
  const reminders = new ReminderSyncStore(store, noop, ready);
  const detail = new ApplicationTrackerDetailService(
    new StatusEventReader(store, ready), interviews, notes, reminders,
  );
  async function seed(companyName: string) {
    const application = await applications.createApplication({
      companyName, roleName: "Backend", deliveryMethod: "manual",
    });
    const interview = await interviews.create(application.id, interviewInput);
    const note = await notes.create(application.id, {
      interviewRoundId: interview.id, noteType: "interview", content: "prep",
    });
    const reminder = await reminders.create(application.id, {
      interviewRoundId: interview.id, title: "Leave for interview",
      remindAt: "2026-12-12T01:00:00.000Z", status: "scheduled",
    });
    return { applicationId: application.id, interview, note, reminder };
  }
  /** The pre-fix delete: only the Application row, leaving its children behind. */
  function orphan(applicationId: string): void {
    const entity = store.getEntity("application", applicationId)!;
    store.enqueue({ operationId: crypto.randomUUID(), entityType: "application",
      entityId: applicationId, action: "delete", expectedVersion: entity.entityVersion,
      payload: {}, localPayload: structuredClone(entity.payload) });
  }
  function deleteRows(): Array<{ type: string; id: string; op: string }> {
    const database = (store as unknown as { database: DatabaseSync }).database;
    return database.prepare(`
      SELECT entity_type AS type, entity_id AS id, operation_id AS op
      FROM local_outbox WHERE action = 'delete' ORDER BY entity_type, entity_id
    `).all() as Array<{ type: string; id: string; op: string }>;
  }
  return { store, applications, interviews, notes, reminders, detail, seed, orphan, deleteRows };
}

test("deleting an Application deletes its children in one transaction, and a retry does not duplicate", async () => {
  const attempts: string[][] = [];
  let failNext = true;
  const w = await world((store) => ({
    getEntity: (type, id) => store.getEntity(type, id),
    listEntities: (type) => store.listEntities(type),
    resolveCreateIdentity: (type, key, request) => store.resolveCreateIdentity(type, key, request),
    enqueue: (mutation) => store.enqueue(mutation),
    enqueueMany(mutations: readonly EnqueueMutation[]): string[] {
      attempts.push(mutations.map((mutation) => mutation.operationId));
      if (!failNext) return store.enqueueMany(mutations);
      failNext = false;
      // An unencodable last row makes SQLite roll the whole batch back.
      return store.enqueueMany(mutations.map((mutation, index) =>
        index === mutations.length - 1 ? { ...mutation, payload: { broken: 1n } } : mutation));
    },
  }));
  const target = await w.seed("Acme");
  const other = await w.seed("Other");
  const operationId = crypto.randomUUID();

  await assert.rejects(w.applications.deleteApplication(target.applicationId, operationId));
  assert.equal(w.store.getEntity("application", target.applicationId)?.operation, "upsert");
  for (const [type, id] of childKeys(target)) {
    assert.equal(w.store.getEntity(type, id)?.operation, "upsert", `${type} rolled back`);
  }
  assert.deepEqual(w.deleteRows(), []);

  const tombstone = await w.applications.deleteApplication(target.applicationId, operationId);
  assert.equal(tombstone.id, target.applicationId);
  assert.equal(attempts.length, 2);
  assert.deepEqual(attempts[1], attempts[0], "a retry reuses the same derived operation ids");
  assert.equal(attempts[1]!.at(-1), operationId, "the Application delete keeps its own operation id");
  assert.equal(new Set(attempts[1]).size, 4);
  for (const [type, id, payload] of childKeys(target)) {
    const entity = w.store.getEntity(type, id)!;
    assert.equal(entity.operation, "delete", `${type} is a tombstone`);
    assert.equal(entity.payload.id, payload.id, `${type} tombstone keeps its content`);
  }
  for (const [type, id] of childKeys(other)) {
    assert.equal(w.store.getEntity(type, id)?.operation, "upsert", `unrelated ${type} untouched`);
  }
  const rows = w.deleteRows();
  assert.equal(rows.length, 4);
  assert.deepEqual(rows.map((row) => row.op).sort(), [...attempts[1]!].sort());

  await assert.rejects(w.applications.deleteApplication(target.applicationId, operationId), /不存在/u);
  assert.equal(w.deleteRows().length, 4, "a repeated delete writes nothing new");
  w.store.close();
});

test("children of a deleted Application can no longer be updated or deleted", async () => {
  const w = await world();
  const { applicationId, interview, note, reminder } = await w.seed("Acme");
  w.orphan(applicationId);
  const gone = /投递记录不存在/u;

  await assert.rejects(w.reminders.update(reminder.id, {
    interviewRoundId: interview.id, title: "edited orphan",
    remindAt: reminder.remindAt, status: "scheduled",
  }), gone);
  await assert.rejects(w.reminders.markDelivered(reminder.id, new Date().toISOString()), gone);
  await assert.rejects(w.notes.update(note.id, {
    interviewRoundId: interview.id, noteType: "interview", content: "edited orphan",
  }), gone);
  await assert.rejects(w.interviews.update(interview.id, { ...interviewInput, interviewer: "Lin" }), gone);
  await assert.rejects(w.reminders.delete(reminder.id), gone);
  await assert.rejects(w.notes.delete(note.id), gone);
  await assert.rejects(w.interviews.delete(interview.id), gone);
  for (const [type, id] of childKeys({ interview, note, reminder })) {
    assert.equal(w.store.getEntity(type, id)?.operation, "upsert", `${type} unchanged`);
  }
  w.store.close();
});

test("listing and overview counts ignore children of a deleted Application", async () => {
  const w = await world();
  const orphaned = await w.seed("Acme");
  const live = await w.seed("Other");
  w.orphan(orphaned.applicationId);

  const overview = await w.detail.overview();
  assert.deepEqual(overview.interviews.map((item) => item.id), [live.interview.id]);
  assert.deepEqual(overview.notes.map((item) => item.id), [live.note.id]);
  assert.deepEqual(overview.reminders.map((item) => item.id), [live.reminder.id]);
  const detail = await w.detail.get(orphaned.applicationId);
  assert.equal(detail.interviews.length + detail.notes.length + detail.reminders.length, 0);
  assert.deepEqual((await w.reminders.list()).map((item) => item.id), [live.reminder.id]);
  const kept = await w.detail.get(live.applicationId);
  assert.equal(kept.interviews.length + kept.notes.length + kept.reminders.length, 3);
  w.store.close();
});

function childKeys(seed: {
  interview: { id: string }; note: { id: string }; reminder: { id: string };
}): Array<[SyncEntityType, string, { id: string }]> {
  return [seed.interview, seed.note, seed.reminder].map((item, index) =>
    [CHILD_TYPES[index]!, item.id, item]);
}
