import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

import type { LocalSyncStore as Store } from "../src/desktop/main/sync/local-sync-store.js";

// Real LocalSyncStore (SQLite + codec) with only the Electron surface stubbed.
const userData = await mkdtemp(join(tmpdir(), "coolto-tracker-interview-link-"));
(globalThis as Record<string, unknown>).__trackerInterviewLinkElectron = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
};
const stubUrl = `data:text/javascript,${encodeURIComponent(
  "const s = globalThis.__trackerInterviewLinkElectron; export const app = s.app; export const safeStorage = s.safeStorage; export default s;",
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
const { NoteProposalService } = await import("../src/desktop/main/tracker/note-proposal-service.js");
const { ReminderSyncStore } = await import("../src/desktop/main/tracker/reminder-sync-store.js");
const { ReminderProposalService } = await import(
  "../src/desktop/main/tracker/reminder-proposal-service.js"
);

after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

const remindAt = "2026-12-12T01:00:00.000Z";

async function world() {
  const store: Store = await LocalSyncStore.open(
    "local://desktop", `user-${Math.random().toString(16).slice(2)}`,
  );
  const noop = () => undefined;
  const ready = async () => undefined;
  const applications = new ApplicationSyncStore(store, noop, ready);
  const interviews = new InterviewSyncStore(store, noop, ready);
  const notes = new NoteSyncStore(store, noop, ready);
  const reminders = new ReminderSyncStore(store, noop, ready);
  async function application(): Promise<string> {
    return (await applications.createApplication({
      companyName: "Acme", roleName: "Backend", deliveryMethod: "manual",
    })).id;
  }
  async function interview(applicationId: string, roundNumber: number): Promise<string> {
    return (await interviews.create(applicationId, {
      roundNumber, interviewType: "video", scheduledAt: "2026-12-12T02:00:00.000Z",
      timezone: "Asia/Shanghai", durationMinutes: 60, status: "scheduled",
    })).id;
  }
  return {
    store, interviews, notes, reminders, application, interview,
    noteProposals: new NoteProposalService(notes),
    reminderProposals: new ReminderProposalService(reminders),
  };
}

test("after its interview is deleted, a reminder can be marked delivered and linked records stay editable", async () => {
  const w = await world();
  const applicationId = await w.application();
  const interviewId = await w.interview(applicationId, 1);
  const reminder = await w.reminders.create(applicationId, {
    interviewRoundId: interviewId, title: "Interview in 1h", remindAt, status: "scheduled",
  });
  const note = await w.notes.create(applicationId, {
    interviewRoundId: interviewId, noteType: "interview", content: "questions",
  });
  await w.interviews.delete(interviewId);

  const deliveredAt = new Date().toISOString();
  const delivered = await w.reminders.markDelivered(reminder.id, deliveredAt);
  assert.equal(delivered.status, "delivered");
  assert.equal(delivered.deliveredAt, deliveredAt);

  // The editor dialogs send the stored link back unchanged.
  const reminderEdit = await w.reminderProposals.prepareUpdate(reminder.id, {
    interviewRoundId: interviewId, title: "renamed", remindAt, status: "dismissed",
  });
  const renamed = await w.reminderProposals.execute(reminderEdit.id);
  assert.ok("title" in renamed && renamed.title === "renamed" && renamed.status === "dismissed");
  const noteEdit = await w.noteProposals.prepareUpdate(note.id, {
    interviewRoundId: ` ${interviewId} `, noteType: "interview", content: "questions v2",
  });
  const edited = await w.noteProposals.execute(noteEdit.id);
  assert.ok("content" in edited && edited.content === "questions v2");
  assert.equal(edited.interviewRoundId, interviewId);
  w.store.close();
});

test("a changed interview link must still point to a live interview of the same Application", async () => {
  const w = await world();
  const applicationId = await w.application();
  const otherApplicationId = await w.application();
  const deletedId = await w.interview(applicationId, 1);
  const alsoDeletedId = await w.interview(applicationId, 2);
  const liveId = await w.interview(applicationId, 3);
  const foreignId = await w.interview(otherApplicationId, 1);
  const reminder = await w.reminders.create(applicationId, {
    interviewRoundId: deletedId, title: "Prep", remindAt, status: "scheduled",
  });
  const note = await w.notes.create(applicationId, {
    interviewRoundId: deletedId, noteType: "interview", content: "questions",
  });
  await w.interviews.delete(deletedId);
  await w.interviews.delete(alsoDeletedId);
  const reminderInput = (interviewRoundId: string | null) =>
    ({ interviewRoundId, title: "Prep", remindAt, status: "scheduled" as const });
  const noteInput = (interviewRoundId: string | null) =>
    ({ interviewRoundId, noteType: "interview" as const, content: "questions" });

  // Keeping the dead link is allowed; moving it anywhere invalid is not.
  await w.reminders.update(reminder.id, reminderInput(deletedId));
  await w.notes.update(note.id, noteInput(deletedId));
  await assert.rejects(w.reminders.update(reminder.id, reminderInput(alsoDeletedId)), /关联面试不存在/u);
  await assert.rejects(w.notes.update(note.id, noteInput(alsoDeletedId)), /关联面试不存在/u);
  await assert.rejects(w.reminders.update(reminder.id, reminderInput(foreignId)), /不属于当前投递/u);
  await assert.rejects(w.notes.update(note.id, noteInput(foreignId)), /不属于当前投递/u);
  await assert.rejects(w.reminders.create(applicationId, reminderInput(deletedId)), /关联面试不存在/u);
  await assert.rejects(w.notes.create(applicationId, noteInput(deletedId)), /关联面试不存在/u);

  assert.equal((await w.reminders.update(reminder.id, reminderInput(liveId))).interviewRoundId, liveId);
  assert.equal((await w.notes.update(note.id, noteInput(liveId))).interviewRoundId, liveId);
  await assert.rejects(w.reminders.update(reminder.id, reminderInput(deletedId)), /关联面试不存在/u);
  await assert.rejects(w.notes.update(note.id, noteInput(deletedId)), /关联面试不存在/u);
  assert.equal((await w.reminders.update(reminder.id, reminderInput(null))).interviewRoundId, null);
  assert.equal((await w.notes.update(note.id, noteInput(null))).interviewRoundId, null);
  w.store.close();
});
