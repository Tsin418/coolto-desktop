import { createHash } from "node:crypto";

import type { ExperienceRevision } from "../../../../api/types.js";
import { MAX_OLD_REVISIONS } from "../../../../experience/history-model.js";
import {
  boundedText, isPlainRecord, plainList, plainRecord, recordId, timestampText,
} from "../../../../privacy/restore-data.js";
import { ExperienceRevisionArchive } from "../../experience-library/experience-revision-archive.js";
import { findReadable } from "../../sync/readable-records.js";
import type { BusinessRecord } from "./business-records.js";
import type { RestoreInput } from "./restore-plan.js";

const MAX_BODY = 1_000_000;

/**
 * The earlier texts of experiences. They belong to the text they led to: an experience that was
 * edited here keeps its own history, and one without any gets it back.
 */
export function planExperienceHistory(
  input: RestoreInput, added: readonly BusinessRecord[],
): { write(): void } {
  const { syncStore } = input.targets;
  const archive = new ExperienceRevisionArchive(syncStore.revisions);
  const current = new Map(added.map(({ id, payload }) => [id, payload.currentRevisionId]));
  const found: Array<{ id: string; revisions: ExperienceRevision[] }> = [];
  for (const { id, currentRevisionId } of exportedExperiences(input)) {
    if (current.has(id)) continue;
    const here = findReadable(syncStore, "experience", id);
    if (here && here.operation !== "delete" && here.payload.currentRevisionId === currentRevisionId &&
        archive.list(id, null).length === 0) current.set(id, currentRevisionId);
  }
  for (const value of input.content.experienceHistory) {
    if (!isPlainRecord(value) || typeof value.experienceId !== "string" || !current.has(value.experienceId)) continue;
    const id = value.experienceId;
    const revisions = plainList(value.revisions).slice(-MAX_OLD_REVISIONS)
      .flatMap((item) => readRevision(id, item) ?? [])
      .filter((revision) => revision.id !== current.get(id));
    if (revisions.length > 0) found.push({ id, revisions });
  }
  return { write: () => { for (const { id, revisions } of found) archive.restore(id, revisions); } };
}

function exportedExperiences(input: RestoreInput): Array<{ id: string; currentRevisionId: unknown }> {
  return (input.content.business.get("experience") ?? [])
    .flatMap(({ id, currentRevisionId }) => typeof id === "string" ? [{ id, currentRevisionId }] : []);
}

function readRevision(experienceId: string, value: unknown): ExperienceRevision | undefined {
  try {
    const revision = plainRecord(value, "历史正文");
    const content = boundedText(revision.content, "历史正文", MAX_BODY);
    return {
      id: recordId(revision.id), experienceId, content,
      source: boundedText(revision.source, "历史正文来源", 100) as ExperienceRevision["source"],
      revisionHash: createHash("sha256").update(content).digest("hex"),
      factBankStatus: "not_applicable", createdAt: timestampText(revision.createdAt),
    };
  } catch {
    return undefined;
  }
}
