import type {
  ApplicationCreateInput,
  ApplicationRecord,
  ApplicationTransitionInput,
  ApplicationUpdateInput,
  ApplicationWriteProposal,
} from "../../../tracker/types.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import type { LocalEntity } from "../sync/local-sync-types.js";
import type { ApplicationAssetLinks, FrozenApplicationAssets } from "./application-assets.js";
import type { NewApplicationJob } from "./application-new-job.js";
import type { ApplicationSyncStore } from "./application-sync-store.js";

export type ApplicationProposalHandle = { id: string };
type ApplicationStorage = Pick<LocalSyncStore, "getEntity">;

export const APPLICATION_CHANGED = "投递记录已变化，请重新检查后再确认";

/** What every proposal about a stored application was prepared against. */
interface ApplicationBaseline {
  applicationId: string;
  expectedVersion: number;
  expectedLocalVersion: number;
  assets: FrozenApplicationAssets;
}

export type StoredApplicationProposal =
  | {
    view: ApplicationWriteProposal; create: ApplicationCreateInput; assets: FrozenApplicationAssets;
    sent?: ApplicationAssetLinks | undefined;
    job?: NewApplicationJob | undefined;
  }
  | ApplicationBaseline & { view: ApplicationWriteProposal; update: ApplicationUpdateInput }
  | ApplicationBaseline & { view: ApplicationProposalHandle; transition: ApplicationTransitionInput }
  | ApplicationBaseline & { view: ApplicationProposalHandle; delete: true; withJob?: string | undefined };

export function applicationVersion(
  storage: ApplicationStorage,
  applicationId: string,
): Pick<LocalEntity, "entityVersion" | "localVersion"> {
  const entity = storage.getEntity("application", applicationId);
  if (!entity || entity.operation === "delete") throw new Error("Application 不存在");
  return entity;
}

export function assertApplicationVersion(
  storage: ApplicationStorage,
  applicationId: string,
  expectedVersion: number,
  expectedLocalVersion: number,
): void {
  const current = applicationVersion(storage, applicationId);
  if (
    current.entityVersion !== expectedVersion ||
    current.localVersion !== expectedLocalVersion
  ) {
    throw new Error(APPLICATION_CHANGED);
  }
}

/** Finds one durable Application for a frozen submission intent. */
export async function findExistingApplicationBySubmissionKey(
  applications: Pick<ApplicationSyncStore, "listApplications">,
  input: {
    dedupeKey: string;
    jdId: string;
    resumeId: string;
    resumeContentHash: string;
  },
): Promise<ApplicationRecord | undefined> {
  const values = [
    input.dedupeKey,
    input.jdId,
    input.resumeId,
    input.resumeContentHash,
  ];
  if (values.some((value) =>
    typeof value !== "string" || !value || value.trim() !== value
  )) {
    throw new Error("投递恢复键参数无效：字段必须为非空且不得包含首尾空格");
  }
  const key = input.dedupeKey;
  let cursor: string | undefined;
  const candidates: ApplicationRecord[] = [];
  while (true) {
    const page = await applications.listApplications(
      cursor ? { limit: 500, cursor } : { limit: 500 },
    );
    candidates.push(...page.items.filter((item) => item.dedupeKey === key));
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  if (candidates.length === 0) return undefined;
  if (candidates.length > 1) {
    throw new Error("投递恢复键匹配到多条 Application");
  }
  const candidate = candidates[0];
  if (!candidate) return undefined;
  if (
    candidate.jdId !== input.jdId ||
    candidate.resumeId !== input.resumeId ||
    candidate.resumeContentHashSnapshot !== input.resumeContentHash
  ) {
    throw new Error("投递恢复键不匹配，请重新读取并确认");
  }
  return candidate;
}
