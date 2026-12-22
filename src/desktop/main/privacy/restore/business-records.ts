import { createHash } from "node:crypto";

import { validateExperienceSnapshot } from "../../../../experience/validation.js";
import {
  boundedText, plainRecord, recordId, timestampText, webLink, type PlainRecord,
} from "../../../../privacy/restore-data.js";
import type { SyncEntityType } from "../../../../sync/types.js";
import { APPLICATION_STATUSES } from "../../../../tracker/types.js";
import { toApplicationRecord } from "../../application-library/application-sync-normalizer.js";
import { toExperienceDetail } from "../../experience-library/experience-sync-mapping.js";
import { toJdRecord } from "../../jd-library/jd-sync-mapping.js";
import { toPreference, toPreferenceLocalPayload } from "../../preference/preference-sync-mapping.js";
import { toLocalPayload, toResume } from "../../resume-library/resume-sync-mapping.js";
import type { LocalEntity } from "../../sync/local-sync-types.js";
import { toInterview } from "../../tracker/interview-sync-mapping.js";
import { toNote } from "../../tracker/note-sync-mapping.js";
import { toReminder } from "../../tracker/reminder-sync-mapping.js";
import { childBase, enumValue, nullableString } from "../../tracker/tracker-mapping-utils.js";

const MAX_BODY = 1_000_000;

export interface BusinessRecord {
  id: string;
  entityType: SyncEntityType;
  payload: PlainRecord;
}

type Read = (payload: PlainRecord, entity: LocalEntity, ownerId: string) => PlainRecord;

/**
 * Every record passes the mapper the app itself reads it with, so nothing is stored that a page
 * could not open. Fields the mapper does not know are kept; hashes are computed again.
 */
const READERS: Record<string, { entityType: SyncEntityType; read: Read }> = {
  experience: { entityType: "experience", read: experience },
  jd: { entityType: "job_description", read: jobDescription },
  resume: { entityType: "resume", read: resume },
  application: { entityType: "application", read: application },
  application_status_event: { entityType: "application_status_event", read: statusEvent },
  interview_round: {
    entityType: "interview_round", read: (payload, entity) => (toInterview(entity), payload),
  },
  application_note: {
    entityType: "application_note",
    read: (payload, entity) => {
      boundedText(toNote(entity).content, "笔记正文", MAX_BODY);
      return payload;
    },
  },
  reminder: { entityType: "reminder", read: (payload, entity) => (toReminder(entity), payload) },
  user_preference: {
    entityType: "user_preference",
    read: (_payload, entity, ownerId) => toPreferenceLocalPayload(toPreference(entity, ownerId)),
  },
};

export function readBusinessRecord(kind: string, value: PlainRecord, ownerId: string): BusinessRecord {
  const reader = READERS[kind];
  if (!reader) throw new Error("未知的数据类型");
  const id = recordId(value.id);
  timestampText(value.createdAt);
  // A deleted or conflicting record is never exported, so a restored one is plain and current.
  const { deletedAt: _deletedAt, syncStatus: _syncStatus, ...payload } = value;
  const entity = importedEntity(reader.entityType, id, payload);
  return { id, entityType: reader.entityType, payload: reader.read(payload, entity, ownerId) };
}

export function importedEntity(entityType: SyncEntityType, entityId: string, payload: PlainRecord): LocalEntity {
  return {
    entityType, entityId, payload, entityVersion: 1, localVersion: 1,
    syncStatus: "pending", operation: "upsert", changedAt: new Date().toISOString(),
  };
}

function experience(payload: PlainRecord, entity: LocalEntity): PlainRecord {
  const detail = toExperienceDetail(entity);
  const revision = plainRecord(payload.currentRevision, "经历正文");
  const content = boundedText(revision.content, "经历正文", MAX_BODY);
  const revisionId = recordId(revision.id);
  const revisionHash = sha256(content);
  validateExperienceSnapshot({
    ...detail, content, status: detail.status, revisionId, revisionHash,
    resumeSectionKey: detail.resumeSectionKey ?? null,
    resumeSectionLabel: detail.resumeSectionLabel ?? null,
  });
  timestampText(payload.updatedAt);
  return {
    ...payload, tags: detail.tags, status: detail.status, currentRevisionId: revisionId,
    currentRevision: { ...revision, id: revisionId, experienceId: entity.entityId, content, revisionHash },
  };
}

function jobDescription(payload: PlainRecord, entity: LocalEntity): PlainRecord {
  const jd = toJdRecord(entity);
  boundedText(jd.title, "职位名称", 2_000);
  boundedText(jd.rawText, "职位原文", MAX_BODY, false);
  timestampText(payload.updatedAt);
  return { ...payload, status: jd.status, sourceUrl: webLink(payload.sourceUrl), jdHash: sha256(jd.rawText) };
}

function resume(payload: PlainRecord, entity: LocalEntity): PlainRecord {
  const full = toResume(entity);
  boundedText(full.title, "简历名称", 2_000);
  boundedText(full.content, "简历内容", MAX_BODY * 4, false);
  if (!Array.isArray(full.structured.sections)) throw new Error("简历内容无效");
  return { ...payload, ...toLocalPayload(full), contentHash: sha256(full.content) };
}

function application(payload: PlainRecord, entity: LocalEntity): PlainRecord {
  toApplicationRecord(entity);
  return { ...payload, targetUrl: webLink(payload.targetUrl) };
}

function statusEvent(payload: PlainRecord, entity: LocalEntity): PlainRecord {
  // Status events have no update time; the application they belong to is checked by the plan.
  childBase({ ...entity, payload: { ...payload, updatedAt: payload.createdAt } });
  if (payload.fromStatus != null) enumValue(payload.fromStatus, APPLICATION_STATUSES, "statusEvent.fromStatus");
  enumValue(payload.toStatus, APPLICATION_STATUSES, "statusEvent.toStatus");
  nullableString(payload.reason, "statusEvent.reason");
  timestampText(payload.occurredAt);
  recordId(payload.operationId);
  return payload;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
