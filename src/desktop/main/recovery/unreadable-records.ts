import { readdir } from "node:fs/promises";

import { app } from "electron";

import { scopedDirectories } from "../../../privacy/local-scope.js";
import type { SyncEntityType } from "../../../sync/types.js";
import type { UnreadableKind, UnreadableRecords } from "../../shared/types/data-recovery.js";
import { toApplicationRecord } from "../application-library/application-sync-normalizer.js";
import { createElectronDeliveryResumeFiles } from "../delivery-resume-files/electron-delivery-resume-files.js";
import { toExperienceDetail } from "../experience-library/experience-sync-mapping.js";
import { toJdRecord } from "../jd-library/jd-sync-mapping.js";
import { toPreference } from "../preference/preference-sync-mapping.js";
import { ConversationRecords } from "../privacy/conversation-records.js";
import { createElectronResumeDraftRepository } from "../resume-drafts/electron-draft-repository.js";
import { toResume } from "../resume-library/resume-sync-mapping.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import type { LocalEntity } from "../sync/local-sync-types.js";
import { readEach } from "../sync/readable-records.js";
import { toInterview } from "../tracker/interview-sync-mapping.js";
import { toNote } from "../tracker/note-sync-mapping.js";
import { toReminder } from "../tracker/reminder-sync-mapping.js";
import { toStatusEvent } from "../tracker/status-event-reader.js";

type Reader = (entity: LocalEntity, ownerId: string) => unknown;

/** Reads each record the way its own list does, so the counts name exactly what a list leaves out. */
const READERS: ReadonlyArray<readonly [SyncEntityType, UnreadableKind, Reader]> = [
  ["user_profile", "profile", (entity) => entity],
  ["experience", "experience", toExperienceDetail],
  ["job_description", "job", toJdRecord],
  ["resume", "resume", toResume],
  ["application", "application", toApplicationRecord],
  ["interview_round", "applicationDetail", toInterview],
  ["application_note", "applicationDetail", toNote],
  ["reminder", "applicationDetail", toReminder],
  ["application_status_event", "applicationDetail", toStatusEvent],
  ["user_preference", "preference", toPreference],
];

/** What the lists leave out because it is damaged, for the notice that says so. */
export async function countUnreadable(
  store: Pick<LocalSyncStore, "listReadableEntities">,
  ownerId: string,
  files: { drafts(): Promise<number>; conversations(): Promise<number>; originals(): Promise<number> },
): Promise<UnreadableRecords> {
  const counts: UnreadableRecords = {};
  const add = (kind: UnreadableKind, count: number): void => {
    if (count > 0) counts[kind] = (counts[kind] ?? 0) + count;
  };
  for (const [type, kind, read] of READERS) {
    const { entities, damaged } = store.listReadableEntities(type);
    const live = entities.filter((entity) => entity.operation !== "delete");
    add(kind, damaged.length + live.length - readEach(live, (entity) => { read(entity, ownerId); return entity; }).length);
  }
  add("draft", await files.drafts());
  add("conversation", await files.conversations());
  add("originalFile", await files.originals());
  return counts;
}

/** Everything of this user, from the files on this computer. */
export function countUnreadableOf(
  store: Pick<LocalSyncStore, "listReadableEntities">, apiBaseUrl: string, ownerId: string,
): Promise<UnreadableRecords> {
  const stored = async (folder: string, extension: string): Promise<number> => {
    const { directory } = scopedDirectories(app.getPath("userData"), folder, apiBaseUrl, ownerId);
    const names = await readdir(directory).catch(() => []);
    return names.filter((name) => name.endsWith(extension)).length;
  };
  return countUnreadable(store, ownerId, {
    drafts: async () => {
      const readable = await createElectronResumeDraftRepository(apiBaseUrl, ownerId).list();
      return await stored("resume-drafts", ".coolto-resume") - readable.length;
    },
    // All of them are named in one list, so they are lost to the app together.
    originals: () => createElectronDeliveryResumeFiles(apiBaseUrl, ownerId).list()
      .then(() => 0, () => stored("delivery-resume-files", ".blob.coolto")),
    conversations: async () => (await new ConversationRecords(apiBaseUrl, ownerId).all()).unreadable,
  });
}
