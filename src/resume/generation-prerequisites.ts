import type { ResumeContactField } from "./contracts/profile-contact.js";
import { ResumeSourceSnapshotError } from "./source-snapshot-error.js";
import { ResumeWorkspaceError } from "./workspace/errors.js";

/** What the user still has to add before any resume can be started. */
export interface MissingResumePrerequisites {
  contact: ResumeContactField[];
  education: boolean;
  /** No other experience is available either. */
  experiences: boolean;
}

const CONTACT_LABELS: Partial<Record<ResumeContactField, string>> = {
  fullName: "姓名",
  phone: "电话",
  contactEmail: "简历联系邮箱",
};

export function contactFieldNames(fields: readonly ResumeContactField[]): string {
  return fields.map((field) => CONTACT_LABELS[field] ?? field).join("、");
}

/** The user can fix these by adding data; any other failure is a real error. */
export function isMissingPrerequisite(error: unknown): boolean {
  return (error instanceof ResumeSourceSnapshotError &&
    (error.code === "missing_required_profile_fields" || error.code === "no_available_experience")) ||
    (error instanceof ResumeWorkspaceError && error.code === "missing_education_source");
}

/** Said to the user as it is: what is missing and where to add it. */
export function missingPrerequisitesText(missing: MissingResumePrerequisites): string {
  const names = [
    ...(missing.contact.length ? [`个人信息里的${contactFieldNames(missing.contact)}`] : []),
    ...(missing.education ? ["至少一段教育经历"] : []),
    ...(missing.experiences ? ["至少一段工作、实习、项目或校园经历"] : []),
  ];
  return [
    `现在还不能生成简历，缺少：${names.join("；")}。`,
    ...(missing.contact.length
      ? ["联系方式可以点对话下方的“填写个人信息”直接填，也可以在对话里发给我。"] : []),
    ...(missing.education ? ["教育经历请告诉我学校、专业、学历和起止时间。"] : []),
    ...(missing.experiences ? ["其他经历可以直接用几句话讲给我听，或上传旧简历。"] : []),
  ].join("");
}
