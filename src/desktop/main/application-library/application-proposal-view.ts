import { createUuidV7 } from "../../../sync/uuid-v7.js";
import type {
  ApplicationCreateInput,
  ApplicationDuplicateWarning,
  ApplicationJdReference,
  ApplicationRecord,
  ApplicationWriteProposal,
} from "../../../tracker/types.js";
import { previousResume, type FrozenApplicationAssets } from "./application-assets.js";
import type { NewApplicationJob } from "./application-new-job.js";
import type { ApplicationSyncStore } from "./application-sync-store.js";

/** What the user reads before an application is saved. */
export function applicationProposalView(
  store: Pick<ApplicationSyncStore, "assets">,
  value: {
    kind: ApplicationWriteProposal["kind"];
    input: Pick<ApplicationCreateInput, "companyName" | "roleName">;
    assets: FrozenApplicationAssets;
    job?: NewApplicationJob | undefined;
    duplicate: ApplicationDuplicateWarning | null;
    current?: ApplicationRecord;
  },
): ApplicationWriteProposal {
  const { input, job, current, assets: { jd, resume } } = value;
  const created: ApplicationJdReference | null = job
    ? { id: job.id, title: job.input.title, company: job.input.company!, created: true } : null;
  return {
    id: createUuidV7(),
    kind: value.kind,
    applicationId: current?.id ?? null,
    companyName: input.companyName.trim(),
    roleName: input.roleName.trim(),
    jd: jd ? store.assets.jdReference(jd) : created,
    resume: resume && { id: resume.id, title: resume.title, ...(resume.file ? { file: true } : {}) },
    previousJd: current ? store.assets.previousJd(current) : null,
    previousResume: current ? previousResume(current) : null,
    resumeContentHashSnapshot: resume?.contentHash ?? "",
    duplicate: value.duplicate,
    preparedAt: new Date().toISOString(),
  };
}

/** Earlier applications for this job, unless it is known that another resume was sent with them. */
export async function applicationDuplicate(
  store: Pick<ApplicationSyncStore, "listApplications">,
  { jd, resume }: FrozenApplicationAssets,
  excludeId?: string,
): Promise<ApplicationDuplicateWarning | null> {
  if (!jd) return null;
  const page = await store.listApplications({ jdId: jd.id, limit: 500 });
  const matches = page.items.filter((item) => item.id !== excludeId &&
    (!resume || !hasResume(item) || (resume.file ? item.resumeFileId : item.resumeId) === resume.id));
  const latest = [...matches].sort((left, right) =>
    applicationTime(right).localeCompare(applicationTime(left)))[0];
  return latest
    ? { count: matches.length, latestStatus: latest.status, latestAppliedAt: latest.appliedAt }
    : null;
}

/** Recording an application does not ask for the resume, so one without may be the same. */
export function hasResume(item: Pick<ApplicationRecord, "resumeId" | "resumeFileId">): boolean {
  return Boolean(item.resumeId || item.resumeFileId);
}

function applicationTime(value: ApplicationRecord): string {
  return value.appliedAt ?? value.createdAt;
}
