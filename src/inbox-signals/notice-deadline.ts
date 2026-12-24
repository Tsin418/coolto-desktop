import { AI_INTERVIEW, type NoticeKind } from "./notice-kind.js";

export type NoticeLanguage = "zh" | "en";

const TITLES = {
  aiInterview: ["完成 AI 面试", "Complete the AI interview"],
  writtenTest: ["完成笔试", "Complete the written test"],
  assessment: ["完成测评", "Complete the assessment"],
  offer: ["回复录用通知", "Reply to the offer"],
  joinInterview: ["确认是否参加面试", "Confirm the interview"],
  joinTest: ["确认是否参加笔试", "Confirm the test"],
  reply: ["回复对方", "Reply to the employer"],
} as const;

const TEST = /笔试|测评|作答|答题|assessment|\btest\b/iu;
const REPLY = /回复|确认|反馈|告知|reply|confirm|respond|let (?:us|me) know/iu;

/**
 * What has to be done by then, from the words around that time and their sentence. It is saved as a
 * reminder, so in the language the user reads.
 */
export function deadlineTitle(
  kind: NoticeKind, notice: { clause: string; sentence: string }, language: NoticeLanguage,
): string | null {
  const title = titleOf(kind, notice);
  return title && TITLES[title][language === "en" ? 1 : 0];
}

function titleOf(kind: NoticeKind, { clause, sentence }: { clause: string; sentence: string }): keyof typeof TITLES | null {
  const appointment = kind === "invited" || kind === "changed";
  // "笔试时间：26日19:00，请在25日18:00前确认": the test itself has its own time.
  if (appointment && (REPLY.test(clause) || !TEST.test(clause) && REPLY.test(sentence))) {
    return TEST.test(sentence) ? "joinTest" : "joinInterview";
  }
  if (kind === "assessment" && AI_INTERVIEW.test(sentence)) return "aiInterview";
  if (kind === "assessment" || TEST.test(sentence)) return /笔试/u.test(sentence) ? "writtenTest" : "assessment";
  if (kind === "offer") return "offer";
  return REPLY.test(sentence) ? "reply" : null;
}
