import type { BrowserPageJobView } from "@desktop/types";
import { translate, translateFormat } from "../i18n/locale";

export type BrowserFilledField = NonNullable<NonNullable<BrowserPageJobView["saved"]>["fills"]>[number];

const NAMES: Record<BrowserFilledField, string> = { company: "公司", sourceUrl: "链接", location: "城市", rawText: "岗位描述" };

export function fieldNames(fields: readonly BrowserFilledField[]): string {
  const names = fields.map((field) => translate(NAMES[field]));
  const last = names.pop() ?? "";
  return names.length ? translateFormat("{first}和{last}", { first: names.join(translate("、")), last }) : last;
}
