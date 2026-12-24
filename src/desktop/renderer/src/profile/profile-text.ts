import type { UserProfile } from "../../../../api/types.js";
import {
  isProfileCareerStage,
  isProfileLanguage,
  isProfileResumeStyle,
  type ProfileCareerStage,
  type ProfileLanguage,
  type ProfileResumeStyle,
} from "../../../../profile/profile-defaults.js";
import { missingResumeContactFields } from "../../../../resume/contracts/profile-contact.js";
import { PROFILE_EXTRA_LABELS, profileExtraText } from "../../../../profile/profile-extra-labels.js";
import { changedProfileExtras, type ProfileExtras } from "../../../../profile/profile-extras.js";
import { joinWords, translate, translateFormat } from "../i18n/locale.js";
import { PROFILE_FORM_FIELDS, type ProfileFormField } from "./profile-form.js";

const CAREER_STAGE_LABELS: Record<ProfileCareerStage, string> = {
  student: "在校学生",
  early_career: "初级",
  mid_career: "中级",
  senior: "资深",
  leadership: "管理岗位",
  career_change: "转行中",
};
const LANGUAGE_LABELS: Record<ProfileLanguage, string> = { "zh-CN": "中文", "en-US": "英文" };
const STYLE_LABELS: Record<ProfileResumeStyle, string> = {
  standard: "标准", restrained: "克制", direct: "直接",
};

export function profileText(value: string | null | undefined): string {
  return value || translate("未填写");
}

export function profileYearsText(value: number | null | undefined): string | null {
  return value == null ? null : translateFormat("{years} 年", { years: value });
}

/** Stored codes are never shown: a code this version does not know reads as such. */
export function careerStageText(value: string | null | undefined): string {
  if (!value?.trim()) return translate("未设置");
  return translate(isProfileCareerStage(value) ? CAREER_STAGE_LABELS[value] : "未识别");
}

export function languageText(value: string | null | undefined): string {
  if (!value?.trim()) return translate("未设置");
  return translate(isProfileLanguage(value) ? LANGUAGE_LABELS[value] : "未识别");
}

export function resumeStyleText(value: string | null | undefined): string {
  if (!value?.trim()) return translate("未设置");
  return translate(isProfileResumeStyle(value) ? STYLE_LABELS[value] : "未识别");
}

export function targetsText(targets: UserProfile["careerTargets"] | null): string {
  return targets?.map((target) =>
    `${target.isPrimary ? translate("主要：") : ""}${[target.role, ...target.industries, ...target.locations].filter(Boolean).join(" · ")}`,
  ).join("；") || translate("未设置");
}

export interface ProfileDiffRow { key: string; before: string; after: string }

function extraText(key: keyof ProfileExtras, profile: ProfileExtras): string {
  return joinWords(profileExtraText(key, profile[key]).map(translate)) || translate("未设置");
}

/** Career, target and default changes of a pending edit, in the words the form uses. */
export function profileCareerDiffs(current: UserProfile, next: UserProfile): ProfileDiffRow[] {
  const rows: ProfileDiffRow[] = [
    { key: "当前职位", before: profileText(current.currentTitle), after: profileText(next.currentTitle) },
    { key: "当前公司", before: profileText(current.currentCompany), after: profileText(next.currentCompany) },
    { key: "工作年限", before: profileText(profileYearsText(current.yearsOfExperience)), after: profileText(profileYearsText(next.yearsOfExperience)) },
    { key: "职业阶段", before: careerStageText(current.careerStage), after: careerStageText(next.careerStage) },
    { key: "默认语言", before: languageText(current.preferredLanguage), after: languageText(next.preferredLanguage) },
    { key: "默认风格", before: resumeStyleText(current.resumeStyle), after: resumeStyleText(next.resumeStyle) },
    { key: "求职目标", before: targetsText(current.careerTargets), after: targetsText(next.careerTargets) },
  ];
  return [...rows.filter((row) => row.before !== row.after), ...changedProfileExtras(current, next).map((key) => ({
    key: PROFILE_EXTRA_LABELS[key], before: extraText(key, current), after: extraText(key, next),
  }))];
}

/** The contact fields a resume cannot be written without and that are still empty. */
export function missingResumeFields(profile: UserProfile): ProfileFormField[] {
  const missing = new Set(missingResumeContactFields({
    fullName: profile.fullName ?? null, phone: profile.phone ?? null,
    contactEmail: profile.contactEmail ?? null,
    location: null, linkedinUrl: null, githubUrl: null, personalWebsite: null,
  }));
  return PROFILE_FORM_FIELDS.filter((field) => missing.has(field.key));
}
