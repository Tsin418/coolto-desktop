import type { ApplicationRecord, ApplicationStatus } from "@desktop/types";
import { DELIVERY_METHOD_LABELS } from "../../../../tracker/delivery-method.js";
import { localeCode, localizedRecord, translate } from "../i18n/locale";

export const STATUS_LABELS = localizedRecord<ApplicationStatus>({
  applied: "已投递",
  screening: "筛选沟通",
  interviewing: "面试",
  offer: "Offer",
  rejected: "已拒绝",
  no_response: "无回应",
});

export function transitionLabel(
  current: ApplicationStatus,
  target: ApplicationStatus,
): string {
  return current === "interviewing" && target === "interviewing"
    ? translate("记录下一轮面试")
    : localeCode() === "zh-CN"
      ? `转为${target === "offer" ? " " : ""}${STATUS_LABELS[target]}`
      : `Move to ${STATUS_LABELS[target]}`;
}

export function syncLabel(value: ApplicationRecord["syncStatus"]): string {
  if (value === "conflict") return translate("版本冲突");
  if (value === "failed") return translate("写入失败");
  return translate("已保存");
}

/** Saved is what everything here is; only trouble deserves a label. */
export function syncProblem(value: ApplicationRecord["syncStatus"]): string | undefined {
  return value === "conflict" || value === "failed" ? syncLabel(value) : undefined;
}

export function deliveryLabel(value: ApplicationRecord["deliveryMethod"]): string {
  return translate(DELIVERY_METHOD_LABELS[value]);
}
