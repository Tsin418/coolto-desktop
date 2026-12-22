import type { ExperienceRevision } from "../../../api/types.js";
import { MAX_OLD_REVISIONS } from "../../../experience/history-model.js";
import type { LocalEntity } from "../sync/local-sync-types.js";
import type { LocalRevisionStore, PastWrite, StoredRevision } from "../sync/local-revision-store.js";
import { sha256, toExperienceRevision } from "./experience-sync-mapping.js";

const TYPE = "experience";

/** The earlier texts of every experience, kept on this computer only. */
export class ExperienceRevisionArchive {
  public constructor(private readonly store: LocalRevisionStore) {}

  /** Call once when the workspace opens: recovers texts written before history was kept. */
  public prepare(): void {
    this.store.seedOnce(TYPE, MAX_OLD_REVISIONS, writtenTexts);
    this.store.removeOrphans(TYPE);
  }

  /**
   * Call before a write. Only a new text has a new revision id, so renaming or archiving an
   * experience adds nothing. The current text may be in the archive already (after a crash, or
   * from `prepare`): `list` hides it, and it is never added twice.
   */
  public keepReplaced(before: LocalEntity | undefined, nextRevisionId: string | null | undefined): void {
    const current = before && before.operation !== "delete"
      ? toExperienceRevision(before.payload.currentRevision) : undefined;
    if (!before || !current?.id || current.id === nextRevisionId) return;
    this.restore(before.entityId, [current]);
  }

  /** Puts back texts from a backup, oldest first. Ids that are already here are left alone. */
  public restore(experienceId: string, revisions: readonly ExperienceRevision[]): void {
    this.store.add(TYPE, revisions.map((revision) => stored(experienceId, revision)), MAX_OLD_REVISIONS);
  }

  /** Newest first, without the text the experience has now. */
  public list(experienceId: string, currentRevisionId: string | null | undefined): ExperienceRevision[] {
    return this.store.list(TYPE, experienceId)
      .filter((row) => row.revisionId !== currentRevisionId)
      .flatMap((row) => toExperienceRevision(row.payload) ?? []);
  }

  public forget(experienceId: string): void {
    this.store.remove(TYPE, experienceId);
  }
}

/** Every write repeats the whole text, so only the first write of each text starts a version. */
function writtenTexts(writes: PastWrite[]): StoredRevision[] {
  const versions = new Map<string, ExperienceRevision[]>();
  for (const { entityId, action, createdAt, payload } of writes) {
    if (action === "delete") { versions.delete(entityId); continue; }
    const { revisionId, content, source } = payload;
    if (typeof revisionId !== "string" || typeof content !== "string") continue;
    const known = versions.get(entityId) ?? [];
    if (known.at(-1)?.content === content) continue;
    known.push({
      id: revisionId, experienceId: entityId, content,
      source: typeof source === "string" ? source : "manual",
      revisionHash: sha256(content), factBankStatus: "not_applicable", createdAt,
    });
    versions.set(entityId, known);
  }
  return [...versions].flatMap(([entityId, known]) => known.map((revision) => stored(entityId, revision)));
}

function stored(experienceId: string, revision: ExperienceRevision): StoredRevision {
  return {
    entityId: experienceId, revisionId: revision.id, createdAt: revision.createdAt,
    payload: { ...revision, experienceId },
  };
}
