import type { ExperienceDetail, ExperienceRevision } from "../../../api/types.js";
import type {
  ExperienceHistoryPage,
  ExperienceHistoryRequest,
} from "../../../experience/maintenance-types.js";
import { stripMaterialMarkers } from "../../../experience/material-content.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import { repairOverwrittenTexts } from "./experience-overwritten-text-repair.js";
import { ExperienceRevisionArchive } from "./experience-revision-archive.js";
import { toExperienceDetail } from "./experience-sync-mapping.js";

const PAGE_SIZE = 10;

/** The current text of an experience followed by its earlier ones, all from this computer. */
export class ExperienceHistoryService {
  private constructor(
    private readonly local: LocalSyncStore,
    private readonly archive: ExperienceRevisionArchive,
  ) {}

  public static open(local: LocalSyncStore): ExperienceHistoryService {
    const archive = new ExperienceRevisionArchive(local.revisions);
    try {
      archive.prepare();
      repairOverwrittenTexts(local, archive);
    } catch (error: unknown) {
      // Without the oldest versions the workspace is still usable; the next start tries again.
      console.error("[experience-history] older versions could not be prepared", error);
    }
    return new ExperienceHistoryService(local, archive);
  }

  public async list(request: ExperienceHistoryRequest): Promise<ExperienceHistoryPage> {
    const all = this.#revisions(this.#experience(request.experienceId));
    // A cursor is the last version shown. It is gone once newer edits pushed it over the limit.
    const start = request.cursor ? all.findIndex((item) => item.id === request.cursor) + 1 : 0;
    if (request.cursor && start === 0) return { items: [], nextCursor: null };
    const items = all.slice(start, start + PAGE_SIZE);
    return {
      items,
      nextCursor: start + PAGE_SIZE < all.length ? items.at(-1)!.id : null,
    };
  }

  /** An earlier text to put back. Restoring is an ordinary edit that the user still confirms. */
  public earlierRevision(experienceId: string, revisionId: string): ExperienceRevision {
    const experience = this.#experience(experienceId);
    const revision = this.#revisions(experience).find((item) => item.id === revisionId);
    if (!revision) throw new Error("这个版本已不在这台电脑上，请重新打开版本记录");
    if (reads(revision) === reads(experience.currentRevision)) {
      throw new Error("该版本正文已是当前内容");
    }
    return revision;
  }

  #revisions(experience: ExperienceDetail): ExperienceRevision[] {
    // A text of references alone is what 0.1.27 left of an overwritten one: nothing to read or restore.
    const earlier = this.archive.list(experience.id, experience.currentRevisionId)
      .filter((item) => reads(item)?.trim());
    const all = experience.currentRevision ? [experience.currentRevision, ...earlier] : earlier;
    // Linking a material writes a new version whose text reads the same.
    return all.filter((item, index) => index === 0
      || reads(item) !== reads(all[index - 1]));
  }

  #experience(experienceId: string): ExperienceDetail {
    const entity = this.local.getEntity("experience", experienceId);
    if (!entity || entity.operation === "delete") throw new Error("这条经历已不存在");
    return toExperienceDetail(entity);
  }
}

/** The text as the user sees it. */
function reads(revision: ExperienceRevision | null | undefined): string | undefined {
  return revision ? stripMaterialMarkers(revision.content) : undefined;
}
