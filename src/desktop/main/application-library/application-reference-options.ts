import { jobHint } from "../../../jd/job-hint.js";
import type { DeliveryResumeFile } from "../../../delivery-resume-files/types.js";
import type { ApplicationReferenceOption, ApplicationReferenceOptions } from "../../../tracker/types.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import type { LocalEntity } from "../sync/local-sync-types.js";
import { liveEntities } from "../sync/readable-records.js";

/** The user's uploaded original resume files, which live outside the synced entities. */
export interface ApplicationFileReader {
  list(): Promise<Array<Pick<DeliveryResumeFile, "id" | "title" | "type" | "sha256"> & { preferred?: boolean }>>;
}

/** Reads every job and resume once: each read decrypts the whole text, for a few words of it. */
export async function applicationReferenceOptions(
  store: Pick<LocalSyncStore, "listEntities">, reader: ApplicationFileReader,
): Promise<ApplicationReferenceOptions> {
  const files = await reader.list();
  const jds = titled(liveEntities(store, "job_description"));
  const jobs = new Map(jds.map((jd) => [jd.id, jd]));
  return {
    jds: jds.map(({ id, title, payload }) => ({
      // An archived job is put away; an archived Resume may well be the one that was sent.
      id, title, ...company(payload), ...hint(title, payload), ...(payload.status === "archived" ? { archived: true as const } : {}),
      ...optionalText("savedAt", payload.createdAt), ...optionalText("url", payload.sourceUrl),
      ...(typeof payload.rawText === "string" && !payload.rawText.trim() ? { withoutText: true as const } : {}),
    })),
    resumes: titled(liveEntities(store, "resume")).map(({ id, title, payload }) => ({
      id, title, ...targetJd(payload.jdId, jobs), ...belowStandard(payload.qualityStatus),
    })),
    files: files.map(({ id, title, type, preferred }) =>
      ({ id, title, type, ...preferred ? { preferred: true as const } : {} })),
  };
}

export function textOf(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function company(payload: LocalEntity["payload"] | undefined): { company?: string } {
  return optionalText("company", payload?.company);
}

function hint(title: string, payload: LocalEntity["payload"]): { hint?: string } {
  return company(payload).company ? {} : optionalText("hint",
    jobHint({ title, location: textOf(payload.location), rawText: textOf(payload.rawText) }));
}

interface TitledAsset extends ApplicationReferenceOption { payload: LocalEntity["payload"] }

function titled(entities: readonly LocalEntity[]): TitledAsset[] {
  return entities.flatMap(({ entityId, payload }) => {
    const title = textOf(payload.title);
    return title ? [{ id: entityId, title, payload }] : [];
  }).sort((left, right) => left.title.localeCompare(right.title, "zh-CN"));
}

function optionalText<K extends string>(key: K, value: unknown): { [name in K]?: string } {
  const text = textOf(value);
  return (text ? { [key]: text } : {}) as { [name in K]?: string };
}

function belowStandard(quality: unknown): { belowStandard?: boolean } {
  return quality === "needs_revision" || quality === "failed" ? { belowStandard: true } : {};
}

function targetJd(
  jdId: unknown, jobs: ReadonlyMap<string, TitledAsset>,
): { targetJdTitle?: string | null; targetJdCompany?: string } {
  if (typeof jdId !== "string" || !jdId) return {};
  const jd = jobs.get(jdId);
  const name = company(jd?.payload).company;
  return { targetJdTitle: jd?.title ?? null, ...(name ? { targetJdCompany: name } : {}) };
}
