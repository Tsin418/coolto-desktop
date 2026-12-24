import type { ExperienceImportResultArtifact } from "./result-artifact.js";

export interface ExperienceImportResultPresentation {
  title: string;
  summary: string;
  buttonLabel?: string;
}

type TextFormat = (source: string, values: Record<string, string | number>) => string;

const inChinese: TextFormat = (source, values) =>
  source.replace(/\{(\w+)\}/gu, (_match, key: string) => String(values[key]));

/** `format` puts the title and summary into the language of the interface. */
export function presentExperienceImportResult(
  artifact: ExperienceImportResultArtifact,
  format: TextFormat = inChinese,
): ExperienceImportResultPresentation {
  const savedCount = artifact.saved.length;
  const partial = savedCount > 0 && artifact.failedCount > 0;
  const summary = [format("已入库 {count} 条", { count: savedCount })];
  if (artifact.profileSaved) summary.push(format("个人信息已更新", {}));
  if (artifact.originalFile) summary.push(format("原件已存为原始简历", {}));
  if (artifact.failedCount) summary.push(format("{count} 条待重试", { count: artifact.failedCount }));
  if (artifact.skippedDuplicateCount) {
    summary.push(format("{count} 条疑似重复已跳过", { count: artifact.skippedDuplicateCount }));
  }
  return {
    title: format(savedCount === 0
      ? artifact.failedCount ? "经历暂未导入"
        : artifact.profileSaved ? "个人信息已更新"
          : artifact.originalFile ? "原始简历已保存" : "经历暂未导入"
      : partial ? "经历部分导入完成" : "经历导入完成", {}),
    summary: summary.join(" · "),
    ...(savedCount
      ? {
          buttonLabel: savedCount === 1 && !partial
            ? "查看已入库经历"
            : partial
              ? `查看已入库的 ${savedCount} 条经历`
              : `查看 ${savedCount} 条已入库经历`,
        }
      : {}),
  };
}
