import type { UsableResumeFeedback } from "./resume-run-feedback-state.js";

export const DECIDE = "请在预览下方接受或拒绝这处修改。";
const INVITATION = "做过的话，告诉我在哪段经历里、具体做了什么，我补进去；没做过不用管。";

/** The draft is done; what it lacks is one line, and more facts are offered once, not asked for. */
export function usableResumeText(
  usable: UsableResumeFeedback,
  /** The user said there is nothing more, or was already told. */
  invite: boolean,
  /** A change waits for a decision, and until then the buttons above the preview are off. */
  pending = false,
): string {
  const lines = [pending ? DECIDE : "简历可以使用，可以在预览上方保存或导出。"];
  if (usable.hint) {
    lines.push(`提示：${usable.hint}。${
      usable.canPolish && !pending ? "想让版面更满，可以点预览上方的“继续排版”。" : ""}`);
  }
  if (usable.missingSkills.length) {
    lines.push(`岗位要求的“${usable.missingSkills.join("、")}”，经历里没有写到。${invite ? INVITATION : ""}`);
  } else if (invite && usable.hint && !pending) {
    lines.push("想起新的真实经历时，随时告诉我，我补进去。");
  }
  return lines.join("\n");
}

export function invitedBefore(texts: readonly string[]): boolean {
  return texts.some((text) => text.includes(INVITATION));
}
