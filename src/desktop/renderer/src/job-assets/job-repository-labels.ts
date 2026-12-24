import type {
  ApplicationReferenceOptions,
  JobRepositoryJd,
  JobRepositoryResume,
  ResumeLibrarySyncStatus,
  TrackerSyncStatus,
} from "../../../shared/types.js";
import { localeCode, translate } from "../i18n/locale.js";
import { resumeHostLabel } from "../resume-workspace/resume-host-label.js";

export function jobSubtitle(
  jd: Pick<JobRepositoryJd, "title" | "company" | "targetRole"> & { location?: string | null },
): string {
  const title = jd.title.trim();
  const company = jd.company?.trim();
  const targetRole = jd.targetRole?.trim();
  return [
    company,
    jd.location?.trim(),
    targetRole && targetRole !== title ? targetRole : undefined,
  ].filter(Boolean).join(" · ");
}

/** One line that tells two postings with the same title apart; used wherever a job is chosen or linked. */
export function jobOptionLabel(jd: { title: string; company?: string | null | undefined }): string {
  const title = jd.title.trim();
  const company = jd.company?.trim();
  return company && !title.includes(company) ? `${title} · ${company}` : title;
}

/** Resumes written for this job, and the others that were really sent to it. */
export function relatedResumeCount(
  jd: Pick<JobRepositoryJd, "targetedResumeEntryIds" | "otherUsedResumes">,
): number {
  return jd.targetedResumeEntryIds.length + jd.otherUsedResumes.length;
}

/** For whom a resume was written: the job with its company, or what kind of resume it is. */
export function resumeTargetLabel(resume: Pick<JobRepositoryResume, "kind" | "primaryJd">): string {
  return resume.primaryJd.state === "empty"
    ? resumeKindLabel(resume) : jobOptionLabel(resume.primaryJd);
}

/** Nothing leaves this computer in the open-source build, so "pending" is a saved record. */
export function assetSyncLabel(status: TrackerSyncStatus): string {
  if (status === "conflict") return translate("版本冲突");
  if (status === "failed") return translate("写入失败");
  return translate("已保存");
}

export function resumeSyncLabel(status: ResumeLibrarySyncStatus): string {
  return translate({
    cloud_only: "已保存",
    local_only: "本地草稿",
    synced: "已保存",
    local_changes: "有本地修改",
    cloud_changes: "已保存版本较新",
    conflict: "版本冲突",
  }[status]);
}

export function resumeKindLabel(resume: Pick<JobRepositoryResume, "kind">): string {
  if (resume.kind === "local_only") return translate("本地草稿");
  if (resume.kind === "generic") return translate("通用简历");
  if (resume.kind === "missing_jd") return translate("目标 JD 已缺失");
  return translate("针对性简历");
}

/** A general and a tailored resume often share a title; only the label shows which is which. */
export function resumeOptionLabel(
  { title: saved, targetJdTitle: target, targetJdCompany: company, belowStandard }:
    ApplicationReferenceOptions["resumes"][number],
): string {
  const title = resumeHostLabel(saved);
  const kind = resumeKindLabel({
    kind: target === undefined ? "generic" : target === null ? "missing_jd" : "targeted",
  });
  return [title, kind !== title ? kind : undefined, target !== title ? target : undefined,
    company && !target?.includes(company) ? company : undefined,
    belowStandard ? translate("还可以完善") : undefined]
    .filter(Boolean).join(" · ");
}

export function shortDate(value: string | null): string {
  return value ? new Date(value).toLocaleDateString(localeCode()) : "—";
}
