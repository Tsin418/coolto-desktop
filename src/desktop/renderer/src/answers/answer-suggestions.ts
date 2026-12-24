import type { AnswerVaultCategory } from "../../../../agent-task/answer-vault-types.js";
import { normalizeAnswerQuestionKey } from "../../../../agent-task/answer-vault-key.js";
import { translate } from "../i18n/locale.js";

export interface AnswerSuggestion { category: AnswerVaultCategory; question: string }

/** What application forms ask again and again, the most common first. */
export const ANSWER_SUGGESTIONS: readonly AnswerSuggestion[] = [
  { category: "self_introduction", question: "请做一个自我介绍" },
  { category: "motivation", question: "为什么想加入我们公司？" },
  { category: "motivation", question: "为什么应聘这个岗位？" },
  { category: "strengths", question: "你最大的优势是什么？" },
  { category: "strengths", question: "你的不足是什么？" },
  { category: "strengths", question: "介绍一个你最有成就感的项目" },
  { category: "career_plan", question: "未来三到五年的职业规划是什么？" },
  { category: "portfolio", question: "作品集或个人主页链接" },
  { category: "availability", question: "最快什么时候可以到岗？" },
  { category: "salary_range", question: "期望薪资是多少？" },
  { category: "relocation", question: "是否接受异地工作或出差？" },
  { category: "languages", question: "英语水平如何？" },
  { category: "work_authorization", question: "是否需要公司协助办理工作签证？" },
];

/** The ones without an answer yet, whichever language they were written down in. */
export function openSuggestions(answered: readonly { question: string }[]): AnswerSuggestion[] {
  const known = new Set(answered.map(({ question }) => normalizeAnswerQuestionKey(question)));
  return ANSWER_SUGGESTIONS.filter(({ question }) =>
    !known.has(normalizeAnswerQuestionKey(question)) &&
    !known.has(normalizeAnswerQuestionKey(translate(question))));
}
