import { isChatSource, materialSources } from "../../../../experience/material-content.js";
import { translate, translateFormat } from "../i18n/locale.js";

const RECOGNIZED = "（本机识别，请核对）";

/** One line for each file, page or chat that text of this experience was taken from. */
export function experienceSourceLines(content: string): string[] {
  const lines = materialSources(content).map(({ name, date }) => {
    const recognized = name.endsWith(RECOGNIZED);
    const shown = recognized ? name.slice(0, -RECOGNIZED.length) : name;
    return translateFormat("来源：{name}，{date}", {
      name: isChatSource(shown) ? translate("对话里的补充") : shown, date,
    }) + (recognized ? translate(RECOGNIZED) : "");
  });
  return [...new Set(lines)];
}
