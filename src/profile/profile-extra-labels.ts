import { PREFERENCE_VALUE_LABELS } from "../preference/preference-labels.js";
import type { ProfileExtras, ProfileJobType } from "./profile-extras.js";

export const PROFILE_EXTRA_LABELS: Record<keyof ProfileExtras, string> = {
  jobTypes: "求职类型", workMode: "工作方式", expectedSalary: "期望薪资", availability: "到岗时间",
  certificates: "证书", languages: "语言能力", resumeBulletStyle: "要点写法", resumeAvoidTerms: "避用词",
};
export const JOB_TYPE_LABELS: Record<ProfileJobType, string> = {
  social: "社招", campus: "校招", internship: "实习", part_time: "兼职",
};
const CHOICE_LABELS: Partial<Record<keyof ProfileExtras, Record<string, string>>> = {
  jobTypes: JOB_TYPE_LABELS, workMode: PREFERENCE_VALUE_LABELS, resumeBulletStyle: PREFERENCE_VALUE_LABELS,
};

/** The value in words, one item each; the names of choices are Chinese and go through the catalog. */
export function profileExtraText(key: keyof ProfileExtras, value: unknown): string[] {
  const values = (Array.isArray(value) ? value : value ? [value] : []) as string[];
  return values.map((item) => CHOICE_LABELS[key]?.[item] ?? item);
}
