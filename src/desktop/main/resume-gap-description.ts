/** Only for a draft the host would really deliver after a confirmation. */
export const USE_ANYWAY_HINT =
  "需要现在就用的话，可以在预览上方点保存或导出，确认这些原因后照样能用。";

export const ADD_FACTS_HINT = "可以在聊天中补充真实的做法、范围、交付物或结果。";

/** The layout may be enlarged for a short text; the text itself stays below the bar. */
export const FIT_PAGE_HINT = "内容暂时不多的话，可以点预览里的“适应页面”，让版面更匀称。";

/** What still keeps a draft below the bar, for the summary after a run. */
export function resumeGapDescription(state: {
  violationCodes: string[];
  blockerCodes: string[];
  materialQuestion?: string;
}): string {
  const codes = new Set([...state.violationCodes, ...state.blockerCodes]);
  const gaps: string[] = [];
  if (codes.has("bullet_tail_too_short")) {
    gaps.push("部分经历要点的最后一行仍过短，需要补充更具体的方法、范围、交付物或结果");
  }
  if (codes.has("page_underfilled")) {
    gaps.push("现有内容还不足以形成完整的一页简历，需要补充更具体的工作内容或成果");
  }
  if (codes.has("page_overflow") || codes.has("multiple_pages") ||
    codes.has("page_overfilled")) {
    gaps.push("当前内容超过一页，需要继续精简低相关或重复内容");
  }
  if (codes.has("critical_skill_evidence_missing")) {
    gaps.push("目标岗位的关键能力仍缺少可核验的经历支持");
  }
  if (codes.has("supplemental_evidence_not_integrated")) {
    gaps.push("你提供的材料尚未完整写入对应经历");
  }
  if (codes.has("bullet_count_too_low")) {
    gaps.push("部分核心经历的内容还不够完整");
  }
  if (codes.has("item_empty")) {
    gaps.push("有的经历还没有写成要点");
  }
  if (codes.has("item_line_budget_shortfall") ||
    codes.has("item_line_allocation_stale")) {
    gaps.push("部分高相关经历还没有达到应有的内容深度，需要按当前岗位重新分配正文行数");
  }
  if (codes.has("augmented_confirmation_pending")) {
    gaps.push("补写内容仍需要你确认");
  }
  if (!gaps.length && state.materialQuestion) {
    gaps.push(stripMaterialMarker(state.materialQuestion));
  }
  return gaps.length ? gaps.join("；") : "仍有内容需要继续修改";
}

function stripMaterialMarker(value: string): string {
  return value.replace(/^【[^】]+】/u, "").trim();
}
