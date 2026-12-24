import type { TailRepairProgressState } from "./tail-repair-state.js";
import type { ResumeWorkspace } from "./types.js";
import { askForMaterialOnce } from "./material-question-once.js";
import { factNeutralClosureActive } from "./first-generation-policy.js";
import { stopFactNeutralClosure } from "./fact-neutral-stall.js";
import { isDeliverable } from "./usable-delivery.js";

export function workspaceWithTailRepairProgress(
  workspace: ResumeWorkspace,
  tailRepairProgress: TailRepairProgressState,
): ResumeWorkspace {
  if (!tailRepairProgress.stalled) {
    return { ...workspace, tailRepairProgress };
  }
  if (factNeutralClosureActive(workspace) && !isDeliverable(workspace)) {
    return stopFactNeutralClosure({
      workspace: { ...workspace, tailRepairProgress },
      kind: "tail_repair_stalled",
      reason: "事实中性尾行收尾已用尽安全改写仍未能达到门槛",
    });
  }
  return askForMaterialOnce({ ...workspace, tailRepairProgress }, {
    kind: "tail_repair_stalled",
    reason: "全部剩余短尾都已耗尽事实增长或两次事实等价展开仍未能安全落地",
    question: "现有草稿已保留，但剩余内容在现有事实内已经无法继续安全展开。请补充一个尚未写入的具体方法、执行范围、协作对象、交付物或可验证结果；也可以上传旧简历、项目报告、研究材料、模型或汇报 PPT。如果暂时想不到，请直接告诉我，我会根据目标岗位列出具体工作场景帮你一起回忆。",
  });
}
