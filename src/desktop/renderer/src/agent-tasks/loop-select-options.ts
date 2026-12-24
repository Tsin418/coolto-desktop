import { numberSelectOptions } from "../components/dialog-select-options.js";
import type { DialogSelectOption } from "../components/dialog-select-types.js";
import { translate } from "../i18n/locale.js";

export const jobProviderOptions: DialogSelectOption[] = [
  { value: "greenhouse", label: "Greenhouse" },
  { value: "lever", label: "Lever" },
];

export function loopExpiry7And30Options(): DialogSelectOption[] {
  return numberSelectOptions([
    { value: 7, label: translate("7 天") },
    { value: 30, label: translate("30 天") },
  ]);
}

export function loopExpiry1_7_30Options(): DialogSelectOption[] {
  return numberSelectOptions([
    { value: 1, label: translate("1 天") },
    { value: 7, label: translate("7 天") },
    { value: 30, label: translate("30 天") },
  ]);
}

export function loopMailPollIntervalOptions(): DialogSelectOption[] {
  return numberSelectOptions([
    { value: 15, label: translate("每 15 分钟") },
    { value: 30, label: translate("每 30 分钟") },
    { value: 60, label: translate("每小时") },
    { value: 240, label: translate("每 4 小时") },
  ]);
}
