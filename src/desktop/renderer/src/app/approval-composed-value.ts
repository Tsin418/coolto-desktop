import {
  isProfileCareerStage, isProfileLanguage, isProfileResumeStyle,
} from "../../../../profile/profile-defaults";
import { PREFERENCE_VALUE_LABELS } from "../../../../preference/preference-labels";
import { JOB_TYPE_LABELS } from "../../../../profile/profile-extra-labels";
import { localeCode, translate, translateFormat } from "../i18n/locale";
import { careerStageText, languageText, profileYearsText, resumeStyleText } from "../profile/profile-text";

const PRIMARY = "主要：";
const CHOICES = new Set(Object.values({ ...PREFERENCE_VALUE_LABELS, ...JOB_TYPE_LABELS }));

function profilePart(part: string): string {
  const years = /^(\d+) 年$/u.exec(part);
  if (years) return profileYearsText(Number(years[1])) ?? part;
  if (part === "未设置" || part === "未填写" || CHOICES.has(part)) return translate(part);
  if (isProfileCareerStage(part)) return careerStageText(part);
  if (isProfileLanguage(part)) return languageText(part);
  if (isProfileResumeStyle(part)) return resumeStyleText(part);
  return part;
}

/** One or more career targets, or the parts of a profile: `A · B`, `A / B`. */
function profileValue(value: string): string {
  return value.split("；").map((line) => {
    const primary = line.startsWith(PRIMARY);
    const parts = (primary ? line.slice(PRIMARY.length) : line).split(/( · | \/ )/u);
    return (primary ? translate(PRIMARY) : "") + parts.map(profilePart).join("");
  }).join(translate("；"));
}

function timeValue(value: string): string {
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? value
    : time.toLocaleString(localeCode(), { dateStyle: "medium", timeStyle: "short" });
}

function scheduleValue(value: string): string {
  const mail = /^(.+)识别；写入前逐条确认$/u.exec(value)?.[1];
  if (!mail) return translate(value);
  const directions = mail.split("、").map((part) => translate(part));
  return translateFormat("{directions}识别；写入前逐条确认", { directions: directions.join(translate("、")) });
}

/** Values a card puts together from several parts, by the label they appear under. */
export const COMPOSED: Record<string, (value: string) => string> = {
  "当前值": profileValue, "新值": profileValue, "当前目标": profileValue, "新目标": profileValue,
  "有效期至": timeValue, "首次运行": timeValue, "App 日程联动": scheduleValue,
};

/** The heading of a part of a card; one with a number in it is one text for every number. */
export function approvalItemTitle(title: string): string {
  const count = /\d+/u.exec(title)?.[0];
  return count ? translateFormat(title.replace(count, "{count}"), { count }) : translate(title);
}
