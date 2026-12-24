/** Why a draft cannot be saved or exported yet, and what the user can do, without host terms. */
export interface ResumeBlockedReason {
  reason: string;
  nextStep: string;
}
interface Rule extends ResumeBlockedReason {
  codes: readonly string[];
  /** Replaces nextStep once the user has said there is nothing more to add. */
  withoutMaterial?: string;
}

const UNFINISHED: ResumeBlockedReason = {
  reason: "简历还没有写完",
  nextStep: "可以在聊天中让助手继续完善。",
};

const MISSING_CONTACT: ResumeBlockedReason = {
  reason: "缺少姓名、电话或邮箱",
  nextStep: "请先在个人信息里补全，再让助手更新这份简历。",
};

/** First match wins: what must be settled first comes first. */
const RULES: readonly Rule[] = [
  { codes: ["work_unit_map_missing", "reuse_adaptation_pending", "layout_not_current"], ...UNFINISHED },
  { codes: ["supplemental_evidence_not_integrated"], reason: "你补充的内容还没写进简历",
    nextStep: "可以在聊天中让助手继续完善。" },
  { codes: ["multiple_pages", "page_overflow", "page_overfilled"], reason: "内容超出一页",
    nextStep: "可以在聊天中让助手删减，或在预览中精简要点、调小字号或行间距。" },
  { codes: ["item_empty"], reason: "有经历还没写出要点",
    nextStep: "可以在聊天中让助手写这段经历，或让助手换一组经历重新生成；没有更多材料时，直接告诉助手。",
    withoutMaterial: "可以在聊天中让助手写这段经历，或让助手换一组经历重新生成。" },
  { codes: ["font_unavailable"], reason: "简历字体没有加载成功",
    nextStep: "重新启动 Coolto 后再试。" },
  { codes: ["bullet_content_padding"], reason: "有要点写得太空泛",
    nextStep: "可以在预览中改成具体的做法和结果，或让助手改写。" },
  { codes: ["grounded_evidence_missing", "bullet_provenance_missing", "evidence_outside_work_unit"],
    reason: "有要点缺少可核对的事实", nextStep: "可以在聊天中补充事实，或让助手改写这条要点。" },
  { codes: ["sentence_punctuation"], reason: "有要点末尾多了标点",
    nextStep: "可以在预览中删掉末尾的标点，或让助手修改。" },
  { codes: ["augmented_confirmation_pending"], reason: "有 AI 补写的内容等你确认",
    nextStep: "在聊天的确认卡中接受或拒绝即可。" },
  // From here on the resume is usable as it is, so these never hide a reason above.
  { codes: ["page_underfilled"], reason: "内容还没写满一页",
    nextStep: "可以在聊天中补充真实经历；没有更多材料时，直接告诉助手。也可以在预览中修改要点；想让版面更匀称，可以点预览里的“适应页面”。",
    withoutMaterial: "可以在预览中修改要点，或点预览里的“适应页面”让版面更匀称；想起新的真实经历时，再在聊天中补充。" },
  { codes: ["bullet_count_too_low", "item_line_budget_shortfall"], reason: "有的经历写得太少",
    nextStep: "可以在聊天中补充这段经历；没有更多材料时，直接告诉助手。",
    withoutMaterial: "可以在聊天中让助手按现有材料继续完成。" },
  { codes: ["bullet_tail_too_short"], reason: "有要点的最后一行太短",
    nextStep: "可以在聊天中让助手调整，或在预览中修改这条要点。" },
  { codes: ["critical_skill_evidence_missing"], reason: "缺少岗位看重的技能经历",
    nextStep: "可以在聊天中补充相关经历；没有的话，直接告诉助手没有更多材料。",
    withoutMaterial: "可以在聊天中让助手按现有材料继续完成。" },
];

/** The reason alone, for a resume the user knowingly saves or exports below standard. */
export function resumeShortfallReason(code: string): string {
  return (RULES.find((entry) => entry.codes.includes(code)) ?? UNFINISHED).reason;
}

/**
 * Explains the same gate that disables Save and Export; it never decides whether the gate opens.
 * Undefined means nothing is blocking.
 */
export function resumeBlockedReason(input: {
  blockers: readonly { code: string }[];
  violations: readonly { code: string }[];
  pendingChange: boolean;
  noMoreMaterial?: boolean;
  missingContact?: boolean;
}): ResumeBlockedReason | undefined {
  if (input.pendingChange) {
    return { reason: "有一处修改等你决定", nextStep: "请先在预览下方接受或拒绝这处修改。" };
  }
  if (input.missingContact) return MISSING_CONTACT;
  if (!input.blockers.length) return undefined;
  const codes = new Set([...input.blockers, ...input.violations].map((entry) => entry.code));
  const rule = RULES.find((entry) => entry.codes.some((code) => codes.has(code)));
  if (!rule) return UNFINISHED;
  return {
    reason: rule.reason,
    nextStep: (input.noMoreMaterial ? rule.withoutMaterial : undefined) ?? rule.nextStep,
  };
}
