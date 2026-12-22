import { splitMaterialMarkers } from "../../../experience/material-content.js";
import { createUuidV7 } from "../../../sync/uuid-v7.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import { liveEntities } from "../sync/readable-records.js";
import { updateMutation } from "./experience-proposal-mapping.js";
import type { ExperienceRevisionArchive } from "./experience-revision-archive.js";
import { toExperienceDetail } from "./experience-sync-mapping.js";
import { buildExperienceUpdate } from "./experience-write-mapping.js";

/**
 * Version 0.1.27 replaced the text of an experience with the reference when a material was linked
 * to it. Puts the text back above the reference, as linking writes it today. Only a text that is
 * nothing but references, written by that version, is touched, so an edit made since then stays.
 * A record with an open save problem waits: a write would close the problem without asking.
 */
export function repairOverwrittenTexts(local: LocalSyncStore, archive: ExperienceRevisionArchive): void {
  for (const entity of liveEntities(local, "experience")) {
    if (entity.syncStatus === "conflict" || entity.syncStatus === "failed") continue;
    const experience = toExperienceDetail(entity);
    const current = experience.currentRevision;
    if (!current || !isOnlyReferences(current.content)) continue;
    const references = [current.content];
    let lost: string | undefined;
    for (const { content } of archive.list(experience.id, current.id)) {
      if (!isOnlyReferences(content)) { lost = content; break; }
      references.unshift(content);
    }
    if (!lost?.trim()) continue;
    const now = new Date().toISOString();
    // The replaced version is not kept: all of it is part of the new one, and alone it reads empty.
    local.enqueue(updateMutation(entity.entityId, entity.entityVersion, buildExperienceUpdate(
      entity, experience, { content: lost + references.join(""), revisionSource: "import" }, createUuidV7(), now,
    ), now));
  }
}

/** Only 0.1.27 began a text with the blank lines that were meant to follow the lost one. */
function isOnlyReferences(content: string): boolean {
  if (!content.startsWith("\n\n【材料引用】")) return false;
  const { text, markers } = splitMaterialMarkers(content);
  return !text.trim() && markers.length > 0;
}
