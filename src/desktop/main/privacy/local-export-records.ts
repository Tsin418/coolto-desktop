import { readdir } from "node:fs/promises";

import { app } from "electron";

import type { AgentTaskV1 } from "../../../agent-task/task-types.js";
import type { AnswerVaultEntryV1 } from "../../../agent-task/answer-vault-types.js";
import type { ApplyDraft } from "../../../apply/apply-types.js";
import type { DeliveryResumeFileRepository } from "../../../delivery-resume-files/file-repository.js";
import {
  toMaterialExportRecord, type MaterialExportRecordV1,
} from "../../../material/material-export-restore-validation.js";
import type { MaterialRepository } from "../../../material/material-repository.js";
import { hasSearchSettings, type SearchSettings } from "../../../job-search/search-state.js";
import { withoutForbiddenExportFields } from "../../../privacy/export-package.js";
import type { ExportLocalPayload } from "../../../privacy/export-types.js";
import { scopedDirectories } from "../../../privacy/local-scope.js";
import type { LocalResumeDraft } from "../../../resume/draft/types.js";
import { conversationDetail, type StoredConversation } from "../conversation-record.js";
import { ExperienceRevisionArchive } from "../experience-library/experience-revision-archive.js";
import type { FollowedCompanyRecord } from "../job-search/followed-company-records.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import { ConversationRecords } from "./conversation-records.js";
import type { ExportLocalReadOptions } from "./data-export-service.js";
import { mutedSubject } from "../../../tracker/deadlines.js";

/** Where the local parts of an export come from; services and a bare owner provide the same. */
export interface LocalExportSources {
  drafts(): Promise<LocalResumeDraft[]>;
  tasks(): Promise<AgentTaskV1[]>;
  answers(): Promise<AnswerVaultEntryV1[]>;
  applyDrafts(): Promise<ApplyDraft[]>;
  followedCompanies(): Promise<FollowedCompanyRecord[]>;
  jobSearch(): Promise<SearchSettings>;
  /** The open database; without it an export has no experiences either. */
  syncStore(): LocalSyncStore | undefined;
  deliveryFiles: Pick<DeliveryResumeFileRepository, "list" | "content">;
  materials(): Promise<MaterialRepository>;
}

/** `unreadable` counts what is stored but could not be read, so the page can say so. */
export async function readLocalExportRecords(
  sources: LocalExportSources,
  options: ExportLocalReadOptions,
): Promise<{ payload: ExportLocalPayload; unreadable: number }> {
  let unreadable = 0;
  const payload: ExportLocalPayload = {};
  if (options.includeConversations) {
    const read = await new ConversationRecords(options.apiBaseUrl, options.ownerId).all();
    unreadable += read.unreadable;
    payload.conversations = read.records.map(exportedConversation);
  }
  if (options.includeDrafts) {
    const drafts = await sources.drafts();
    unreadable += Math.max(0, await storedDrafts(options) - drafts.length);
    payload.drafts = drafts.map(exportedDraft);
  }
  if (options.includeTasks) payload.tasks = (await sources.tasks()).map(exportedTask);
  await sources.answers().then(
    (answers) => { payload.answers = answers.map(withoutForbiddenExportFields); },
    () => { unreadable += 1; },
  );
  await sources.applyDrafts().then((drafts) => { payload.applyDrafts = drafts; }, () => { unreadable += 1; });
  await sources.followedCompanies().then((companies) => { payload.followedCompanies = companies; }, () => { unreadable += 1; });
  // Unreadable settings are in the same file as the companies, which already counts it.
  await sources.jobSearch().then(
    (settings) => { payload.jobSearch = hasSearchSettings(settings) ? [settings] : []; }, () => undefined);
  const store = sources.syncStore();
  if (store) {
    // The experiences themselves are read, and a failure explained, with the business snapshot.
    try { payload.experienceHistory = experienceHistory(store); } catch { unreadable += 1; }
    try { payload.mutedInterviews = mutedInterviews(store); } catch { unreadable += 1; }
  }
  if (options.includeFiles) {
    const files = await readFiles(sources);
    unreadable += files.unreadable;
    payload.materials = files.materials.map(withoutForbiddenExportFields);
    payload.deliveryFiles = files.deliveryFiles;
  }
  return { payload, unreadable };
}

async function readFiles(sources: LocalExportSources): Promise<{
  materials: MaterialExportRecordV1[]; deliveryFiles: unknown[]; unreadable: number;
}> {
  let unreadable = 0;
  const materials: MaterialExportRecordV1[] = [];
  const deliveryFiles: unknown[] = [];
  // One damaged file must not keep every other one out of the backup.
  try {
    const repository = await sources.materials();
    for (const entry of await repository.list()) {
      try {
        const record = await repository.get(entry.asset.identity.materialId);
        if (record) materials.push(toMaterialExportRecord(record));
      } catch { unreadable += 1; }
    }
  } catch { unreadable += 1; }
  try {
    for (const { slot: _slot, ...file } of await sources.deliveryFiles.list()) {
      try {
        const content = Buffer.from(await sources.deliveryFiles.content(file.id));
        deliveryFiles.push({ ...file, contentBase64: content.toString("base64") });
      } catch { unreadable += 1; }
    }
  } catch { unreadable += 1; }
  return { materials, deliveryFiles, unreadable };
}

/** Switches of interviews, offers and tasks that are gone are left out. */
function mutedInterviews(store: LocalSyncStore): string[] {
  return store.mutedInterviews().filter((key) => {
    const { type, entityId } = mutedSubject(key);
    const entity = store.getEntity(type, entityId);
    return entity !== undefined && entity.operation !== "delete";
  });
}

function experienceHistory(store: LocalSyncStore): unknown[] {
  const archive = new ExperienceRevisionArchive(store.revisions);
  return store.listReadableEntities("experience").entities
    .filter((entity) => entity.operation !== "delete")
    .flatMap((entity) => {
      const revisions = archive.list(entity.entityId, entity.payload.currentRevisionId as string | null).reverse();
      return revisions.length > 0 ? [{ experienceId: entity.entityId, revisions }] : [];
    });
}

/** Readable as a chat, plus the record the app restores it from. */
function exportedConversation(record: StoredConversation): unknown {
  return withoutForbiddenExportFields({ ...conversationDetail(record), record });
}

function exportedDraft(draft: LocalResumeDraft): unknown {
  // Every copy of the workspace holds the profile it was made from, with the user's internal id.
  return withoutForbiddenExportFields(draft);
}

function exportedTask(task: AgentTaskV1): unknown {
  return {
    kind: "agent_task",
    title: task.goal.slice(0, 200),
    status: task.status,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    terminalReason: task.terminalAt ? task.status : null,
  };
}

async function storedDrafts(options: ExportLocalReadOptions): Promise<number> {
  const { directory } = scopedDirectories(
    app.getPath("userData"), "resume-drafts", options.apiBaseUrl, options.ownerId,
  );
  const names = await readdir(directory).catch(() => []);
  return names.filter((name) => name.endsWith(".coolto-resume")).length;
}
