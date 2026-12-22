import type {
  ApplicationReferenceOptions,
  JobRepositoryJd,
  JobRepositoryResume,
  ResumeLibrarySyncStatus,
  TrackerSyncStatus,
} from "@desktop/types";
import { localeCode, translate } from "../i18n/locale";

export function jobSubtitle(
  jd: Pick<JobRepositoryJd, "title" | "company" | "targetRole">,
): string {
  const title = jd.title.trim();
  const company = jd.company?.trim();
  const targetRole = jd.targetRole?.trim();
  return [
    company,
    targetRole && targetRole !== title ? targetRole : undefined,
  ].filter(Boolean).join(" · ");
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
  { title, targetJdTitle: target }: ApplicationReferenceOptions["resumes"][number],
): string {
  const kind = target === undefined ? "generic" : target === null ? "missing_jd" : "targeted";
  return [title, resumeKindLabel({ kind }), target !== title ? target : undefined]
    .filter(Boolean).join(" · ");
}

export function shortDate(value: string | null): string {
  return value ? new Date(value).toLocaleDateString(localeCode()) : "—";
}
