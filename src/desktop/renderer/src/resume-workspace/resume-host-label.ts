import { translate, translateFormat } from "../i18n/locale.js";

/** Names the host gives in Chinese: local versions, a pending change, a resume without a title. */
const HOST_LABELS: ReadonlySet<string> = new Set([
  "生成的初稿", "完成生成", "手动修改", "调整行间距", "调整字号", "适应页面", "还原默认", "接受 AI 修改", "恢复历史版本", "更新个人信息",
  "AI 修改简历内容", "简历内容", "通用简历", "未命名简历",
]);

/** Translates only those; a title or excerpt of the user's own is shown as it is. */
export function resumeHostLabel(value: string): string {
  const [, prefix, label] = /^(恢复|AI 修改)：(.+)$/su.exec(value) ?? [];
  if (prefix && label) {
    return translateFormat(prefix === "恢复" ? "恢复：{label}" : "AI 修改：{label}", {
      label: resumeHostLabel(label),
    });
  }
  return HOST_LABELS.has(value) ? translate(value) : value;
}
