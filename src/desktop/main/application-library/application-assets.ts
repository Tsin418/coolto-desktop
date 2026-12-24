import { isDeepStrictEqual } from "node:util";

import type {
  ApplicationCreateInput,
  ApplicationRecord,
  ApplicationJdReference,
  ApplicationReferenceOption,
  ApplicationReferenceOptions,
  ApplicationResumeReference,
  ApplicationUpdateInput,
} from "../../../tracker/types.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import { findReadable } from "../sync/readable-records.js";
import { savedJobOf } from "./application-new-job.js";
import {
  applicationReferenceOptions, company, textOf, type ApplicationFileReader,
} from "./application-reference-options.js";
import type { ApplicationSnapshots } from "./application-sync-mapping.js";

type AssetStorage = Pick<LocalSyncStore, "getEntity" | "listEntities">;
type AssetType = "job_description" | "resume";

export type { ApplicationFileReader } from "./application-reference-options.js";

/** The job and the one resume an application names: a library Resume or an uploaded file. */
export type ApplicationAssetChoice = Pick<
  ApplicationCreateInput, "jdId" | "resumeId" | "resumeFileId"
>;

/** What a stored application, or a submission that already happened, says about its assets. */
export type ApplicationAssetLinks = Pick<ApplicationRecord,
  "jdId" | "resumeId" | "resumeFileId" | "jdTitleSnapshot" | "resumeTitleSnapshot" | "resumeContentHashSnapshot">;

interface FrozenAsset extends ApplicationReferenceOption {
  /** 0 for an asset without one: a file, or an asset that is gone. */
  localVersion: number;
}
export interface FrozenApplicationAssets {
  jd: FrozenAsset | null;
  resume: (FrozenAsset & { file: boolean; contentHash: string | null }) | null;
}

export const ASSETS_CHANGED = "这个岗位或简历刚刚变化了，请重新检查后再确认";
const MISSING_TITLE = "已删除";
const NO_FILES: ApplicationFileReader = { list: async () => [] };

/** Reads the jobs, library Resumes and original resume files an application refers to. */
export class ApplicationAssets {
  public constructor(
    private readonly store: AssetStorage,
    private readonly files: ApplicationFileReader = NO_FILES,
  ) {}

  public options(): Promise<ApplicationReferenceOptions> {
    return applicationReferenceOptions(this.store, this.files);
  }

  /** The saved job with this company and title. */
  public savedJob(value: Pick<ApplicationCreateInput, "companyName" | "roleName">): string | undefined {
    return savedJobOf(this.store, value);
  }

  /**
   * The chosen assets as they are now. An asset `current` already points at may be gone:
   * the application keeps its frozen title and hash and must stay editable without it.
   */
  public async freeze(
    choice: ApplicationAssetChoice,
    current?: ApplicationAssetLinks,
  ): Promise<FrozenApplicationAssets> {
    const { resumeId, resumeFileId } = resumeChoice(choice, current);
    return {
      jd: choice.jdId ? this.#freezeJd(choice.jdId, current) : null,
      resume: resumeFileId
        ? await this.#freezeFile(resumeFileId, current)
        : resumeId ? this.#freezeResume(resumeId, current) : null,
    };
  }

  public async assertUnchanged(
    frozen: FrozenApplicationAssets,
    choice: ApplicationAssetChoice,
    current?: ApplicationAssetLinks,
  ): Promise<void> {
    const live = await this.freeze(choice, current).catch(() => undefined);
    if (!isDeepStrictEqual(live, frozen)) throw new Error(ASSETS_CHANGED);
  }

  /** Titles and hash stored with an application; an unchanged link keeps what was frozen. */
  public async snapshots(
    input: ApplicationCreateInput | ApplicationUpdateInput,
    current?: ApplicationRecord,
    sent?: ApplicationAssetLinks,
  ): Promise<ApplicationSnapshots> {
    const { resumeId, resumeFileId } = resumeChoice(input, current);
    const sameJd = Boolean(current) && (input.jdId ?? null) === current!.jdId;
    const sameResume = Boolean(current) && resumeId === current!.resumeId &&
      resumeFileId === (current!.resumeFileId ?? null);
    const { jd, resume } = await this.freeze({
      jdId: sameJd ? null : input.jdId ?? null,
      resumeId: sameResume ? null : resumeId,
      resumeFileId: sameResume ? null : resumeFileId,
    }, sent);
    const given: Partial<ApplicationCreateInput> = input;
    return {
      resumeFileId,
      jdTitle: sameJd ? current!.jdTitleSnapshot
        : jd?.title ?? (given.jdTitleSnapshot?.trim() || null),
      resumeTitle: sameResume ? current!.resumeTitleSnapshot
        : resume?.title ?? (given.resumeTitleSnapshot?.trim() || null),
      resumeContentHash: sameResume ? current!.resumeContentHashSnapshot
        : input.resumeContentHashSnapshot ?? resume?.contentHash ?? null,
    };
  }

  /** A job as a review names it. */
  public jdReference(jd: ApplicationReferenceOption): ApplicationJdReference {
    return { id: jd.id, title: jd.title, ...company(findReadable(this.store, "job_description", jd.id)?.payload) };
  }

  /** The job the application was linked to before a correction, by its frozen title. */
  public previousJd(current: ApplicationRecord): ApplicationJdReference | null {
    return current.jdId ? this.jdReference({
      id: current.jdId, title: current.jdTitleSnapshot ?? MISSING_TITLE,
    }) : null;
  }

  #freezeJd(id: string, current?: ApplicationAssetLinks): FrozenAsset {
    const live = this.#entity("job_description", id);
    if (live) return { id, ...live };
    if (current?.jdId !== id) throw new Error("所选的岗位不存在，请重新选择");
    return { id, title: current.jdTitleSnapshot ?? MISSING_TITLE, localVersion: 0 };
  }

  #freezeResume(id: string, current?: ApplicationAssetLinks): FrozenApplicationAssets["resume"] {
    const live = this.#entity("resume", id);
    const linked = current?.resumeId === id;
    if (!live) {
      if (!linked) throw new Error("所选的简历不存在，请重新选择");
      return frozenResume(current, id, false);
    }
    const hash = findReadable(this.store, "resume", id)?.payload.contentHash;
    const contentHash = typeof hash === "string" && /^[0-9a-f]{64}$/u.test(hash) ? hash : null;
    if (!contentHash && !linked) throw new Error("所选简历没有有效的内容指纹");
    return { id, ...live, file: false, contentHash };
  }

  async #freezeFile(id: string, current?: ApplicationAssetLinks): Promise<FrozenApplicationAssets["resume"]> {
    const live = (await this.files.list()).find((item) => item.id === id);
    if (live) return { id, title: live.title, localVersion: 0, file: true, contentHash: live.sha256 };
    if (current?.resumeFileId !== id) throw new Error("所选简历文件不存在，请重新选择");
    return frozenResume(current, id, true);
  }

  #entity(type: AssetType, id: string): { title: string; localVersion: number } | undefined {
    const entity = findReadable(this.store, type, id);
    const title = textOf(entity?.payload.title);
    return entity && entity.operation !== "delete" && title
      ? { title, localVersion: entity.localVersion } : undefined;
  }
}

/** One resume at most. A writer that does not know about files leaves the current one alone. */
export function resumeChoice(
  choice: ApplicationAssetChoice,
  current?: ApplicationAssetLinks,
): { resumeId: string | null; resumeFileId: string | null } {
  const resumeId = choice.resumeId || null;
  const resumeFileId = choice.resumeFileId === undefined
    ? resumeId ? null : current?.resumeFileId ?? null
    : choice.resumeFileId || null;
  if (resumeId && resumeFileId) throw new Error("只能选择一份实际投递的简历");
  return { resumeId, resumeFileId };
}

/** The resume the application was linked to before a correction, by its frozen title. */
export function previousResume(current: ApplicationRecord): ApplicationResumeReference | null {
  const id = current.resumeId ?? current.resumeFileId;
  if (!id) return null;
  return {
    id, title: current.resumeTitleSnapshot ?? MISSING_TITLE,
    ...(current.resumeFileId ? { file: true as const } : {}),
  };
}

function frozenResume(
  current: ApplicationAssetLinks, id: string, file: boolean,
): NonNullable<FrozenApplicationAssets["resume"]> {
  return {
    id, title: current.resumeTitleSnapshot ?? MISSING_TITLE, localVersion: 0, file,
    contentHash: current.resumeContentHashSnapshot,
  };
}
