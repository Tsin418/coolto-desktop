import type { JdSourceKind } from "../../../../jd/source.js";
import { translate } from "../i18n/locale.js";

export function jdSourceLabel(kind: JdSourceKind, url?: string | null): string {
  if (kind === "browser") return translate("浏览器页面");
  if (kind === "imported") return translate(url ? "网页链接" : "文件导入");
  if (kind === "pasted") return translate("粘贴内容");
  if (kind === "search") return translate("搜索");
  if (kind === "sheet") return translate("表格导入");
  return translate("手动录入");
}
