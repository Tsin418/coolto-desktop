import type { ResumeToolProgress } from "../../../../agent/tool-progress.js";
import { translate, translateFormat } from "../i18n/locale.js";

export function startedToolProgressLabel(
  name: string,
  args: unknown,
): string | undefined {
  switch (name) {
    case "search_jds": return translate("正在确认目标岗位");
    case "search_experiences": return translate("正在检索经历库中的相关经历");
    case "get_experience": return translate("正在读取经历详情与可用事实");
    case "begin_experience_material_ingestion":
      return translate("正在读取材料并建立分块、数字和关键产出清单");
    case "record_experience_material_chunk":
      return translate("正在详细整理当前材料分块并检查遗漏");
    case "create_resume_workspace": return translate("正在建立简历草稿并测量整页容量");
    case "pause_resume_for_material": return translate("正在整理需要向你补充确认的信息");
    case "apply_resume_content": return applyStartedLabel(args);
    default: return undefined;
  }
}

export function completedToolProgressLabel(
  progress: ResumeToolProgress | undefined,
): string | undefined {
  if (!progress) return undefined;
  const usage = progress.usageRatio === undefined
    ? undefined
    : `${(progress.usageRatio * 100).toFixed(1)}%`;
  const usageSuffix = usage ? translateFormat("，页面占用率 {usage}", { usage }) : "";
  const remaining = progress.remainingTailCount ?? 0;
  const remainingSuffix = translateFormat("，剩余 {remaining} 条", { remaining });
  switch (progress.phase) {
    case "complete":
      return translate("简历已通过全部生成门槛") + usageSuffix;
    case "tail_repair":
      if ((progress.repairedTailCount ?? 0) > 0) {
        return translateFormat("已修复 {count} 条尾行", { count: progress.repairedTailCount! }) +
          usageSuffix + remainingSuffix;
      }
      if ((progress.progressedTailCount ?? 0) > 0) {
        return translateFormat("已推进 {count} 条尾行修订", { count: progress.progressedTailCount! }) +
          usageSuffix + remainingSuffix;
      }
      if (!(progress.measuredTailCount ?? 0)) {
        return usage
          ? translateFormat("页面占用率 {usage}，正在准备下一批完整尾行改写，剩余 {remaining} 条", { usage, remaining })
          : translateFormat("正在准备下一批完整尾行改写，剩余 {remaining} 条", { remaining });
      }
      return translateFormat("已实测 {count} 份尾行改写", { count: progress.measuredTailCount ?? 0 }) +
        usageSuffix + translateFormat("，正在按反馈调整剩余 {remaining} 条", { remaining });
    case "depth_repair": {
      const stacked = stackedSuffix(progress);
      return (progress.appliedRewriteCount ?? 0) > 0
        ? translateFormat("已应用 {count} 条 bullet 深度扩写", { count: progress.appliedRewriteCount! }) +
          stacked + usageSuffix
        : translate("正在修复一行 bullet") + usageSuffix;
    }
    case "filling":
      if ((progress.appliedRewriteCount ?? 0) > 0) {
        return translateFormat("已应用 {count} 条篇幅扩写", { count: progress.appliedRewriteCount! }) +
          stackedSuffix(progress) + usageSuffix;
      }
      if ((progress.measuredRewriteCount ?? 0) > 0) {
        return translateFormat("已实测 {count} 条篇幅扩写，本轮没有有效增长", {
          count: progress.measuredRewriteCount!,
        }) + usageSuffix;
      }
      return translateFormat("当前页面占用率 {usage}，正在补足到 92%", {
        usage: usage ?? translate("待测"),
      });
    case "trimming":
      return (progress.removedBulletCount ?? 0) > 0
        ? translateFormat("已移除 {count} 条低价值 bullet 并重新排版", {
          count: progress.removedBulletCount!,
        }) + usageSuffix
        : translate("内容超过一页，正在执行最小删减");
    case "awaiting_material": return translate("现有事实不足，正在准备一个具体的补充问题");
    case "awaiting_confirmation": return translate("排版已完成，正在等待你确认补写内容");
    case "drafting":
      return progress.appliedItemCount
        ? translateFormat("已写入 {count} 段经历", { count: progress.appliedItemCount }) + usageSuffix
        : translate("草稿已更新") + usageSuffix;
  }
}

function stackedSuffix(progress: ResumeToolProgress): string {
  return progress.stackedProgressCount
    ? translateFormat("（{count} 条继续叠加）", { count: progress.stackedProgressCount })
    : "";
}

function applyStartedLabel(args: unknown): string {
  const value = args && typeof args === "object"
    ? args as Record<string, unknown>
    : {};
  if (Array.isArray(value.tailRewrites)) return translate("正在生成并实测自然的完整尾行改写");
  if (Array.isArray(value.tailGrowths)) return translate("正在按 CEU 长度预算批量完善尾行");
  if (Array.isArray(value.bulletRemovals)) return translate("正在移除一条低价值 bullet 并重新排版");
  if (Array.isArray(value.lineExpansions)) return translate("正在按内容结构扩写 bullet 并重新排版");
  if (Array.isArray(value.lineRewrites)) return translate("正在批量扩写 bullet 并重新排版");
  if (Array.isArray(value.bulletAdditions)) {
    return translate("正在补足页面内容并重新排版");
  }
  if (Array.isArray(value.bulletUpdates)) return translate("正在调整简历内容并重新排版");
  return translate("正在撰写简历首稿并进行真实排版");
}
