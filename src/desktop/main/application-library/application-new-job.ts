import type { JdCreateInput } from "../../../api/types.js";
import { sameJobName } from "../../../jd/duplicates.js";
import { normalizeJdSourceUrl } from "../../../jd/source.js";
import { createUuidV7 } from "../../../sync/uuid-v7.js";
import type { ApplicationCreateInput } from "../../../tracker/types.js";
import { buildLocalJd, toJdWritePayload } from "../jd-library/jd-sync-mapping.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import type { EnqueueMutation } from "../sync/local-sync-types.js";
import { liveEntities } from "../sync/readable-records.js";

type JobFacts = Pick<ApplicationCreateInput, "companyName" | "roleName" | "targetUrl" | "history">;

/** A job the user applied for without saving it: its description is still to be added. */
export interface NewApplicationJob {
  id: string;
  operationId: string;
  input: JdCreateInput;
}

/** The id is fixed when the application is prepared, so a repeated write creates no second job. */
export function newApplicationJob(value: JobFacts): NewApplicationJob {
  return {
    id: createUuidV7(), operationId: createUuidV7(),
    input: {
      title: value.roleName.trim(), company: value.companyName.trim(), rawText: "",
      sourceKind: value.history ? "sheet" : "manual", sourceUrl: webLink(value.targetUrl),
    },
  };
}

export function newJobMutation({ id, operationId, input }: NewApplicationJob, now: string): EnqueueMutation {
  return {
    operationId, entityType: "job_description", entityId: id, action: "create", expectedVersion: null,
    payload: toJdWritePayload(input, []), localPayload: buildLocalJd(id, input, [], now), createdAt: now,
  };
}

/**
 * The saved job of the same title and company, in its short or registered name. The name as
 * typed comes first; a job that was put away is used only when there is no other.
 */
export function savedJobOf(store: Pick<LocalSyncStore, "listEntities">, value: JobFacts): string | undefined {
  const wanted = { title: value.roleName, company: value.companyName };
  const same = liveEntities(store, "job_description").filter(({ payload }) =>
    sameJobName(wanted, { title: textOf(payload.title), company: textOf(payload.company) }));
  const company = plain(value.companyName);
  const rank = (payload: Record<string, unknown>) =>
    Number(payload.status === "archived") * 2 + Number(plain(payload.company) !== company);
  return same.sort((left, right) => rank(left.payload) - rank(right.payload))[0]?.entityId;
}

function plain(value: unknown): string {
  return textOf(value).normalize("NFKC").replace(/\s+/gu, "").toLocaleLowerCase();
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function webLink(value: string | null | undefined): string | null {
  try { return normalizeJdSourceUrl(value); } catch { return null; }
}
