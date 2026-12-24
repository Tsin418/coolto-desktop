import { ANSWER_REFUSED, refusedAnswerWords } from "../../../../agent-task/answer-vault-rules.js";
import {
  ANSWER_QUESTION_LIMIT, ANSWER_TEXT_CATEGORIES, ANSWER_TEXT_LIMIT, type AnswerVaultCategory,
} from "../../../../agent-task/answer-vault-types.js";
import type { CommonAnswer, CommonAnswerInput } from "../../../shared/types/answers.js";
import { translate, translateFormat } from "../i18n/locale.js";

export interface AnswerDraft {
  id?: string;
  updatedAt?: string;
  category: AnswerVaultCategory;
  question: string;
  answer: string;
  /** Sites as typed: names or pasted addresses, in any usual separation. */
  sites: string;
}

export function answerDraft(from: Partial<CommonAnswer> & { category?: AnswerVaultCategory } = {}): AnswerDraft {
  return {
    ...(from.id ? { id: from.id } : {}), ...(from.updatedAt ? { updatedAt: from.updatedAt } : {}),
    category: from.category ?? "other", question: from.question ?? "", answer: from.answer ?? "",
    sites: (from.siteScope ?? []).join(", "),
  };
}

/** Accepts a pasted address too and keeps its host name; undefined when one is no site. */
export function siteNames(typed: string): string[] | undefined {
  const names = typed.split(/[\s,，、;；]+/u).filter(Boolean).map((part) =>
    part.toLowerCase().replace(/^[a-z][a-z\d+.-]*:\/\//u, "").replace(/[/?#:].*$/u, "").replace(/^www\./u, ""));
  return names.every((name) => /^[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+$/u.test(name)) ? [...new Set(names)] : undefined;
}

/** What keeps the answer from being saved, in the words of the page. */
export function answerProblem(draft: AnswerDraft): { field: "question" | "answer" | "sites"; text: string } | undefined {
  if (!draft.question.trim()) return { field: "question", text: translate("请写下问题") };
  if (draft.question.trim().length > ANSWER_QUESTION_LIMIT) {
    return { field: "question", text: translateFormat("最多 {count} 个字", { count: ANSWER_QUESTION_LIMIT }) };
  }
  if (!draft.answer.trim()) return { field: "answer", text: translate("请写下回答") };
  if (draft.answer.trim().length > ANSWER_TEXT_LIMIT) {
    return { field: "answer", text: translateFormat("最多 {count} 个字", { count: ANSWER_TEXT_LIMIT }) };
  }
  const word = refusedAnswerWords(draft);
  if (word !== undefined) {
    const asked = refusedAnswerWords({ ...draft, answer: "" }) !== undefined;
    return { field: asked ? "question" : "answer",
      text: translateFormat("「{word}」不能保存。{reason}。", { word: word.trim(), reason: translate(ANSWER_REFUSED) }) };
  }
  return siteNames(draft.sites) ? undefined : { field: "sites", text: translate("请填写网站地址，例如 careers.example.com") };
}

export function answerInput(draft: AnswerDraft): CommonAnswerInput {
  return {
    ...(draft.id ? { id: draft.id } : {}), ...(draft.updatedAt ? { updatedAt: draft.updatedAt } : {}),
    category: draft.category, question: draft.question.trim(), answer: draft.answer.trim(),
    siteScope: siteNames(draft.sites) ?? [],
  };
}

/** A fact has an answer only the user knows; for the others the model can write a first version. */
export function canDraftAnswer(category: AnswerVaultCategory): boolean {
  return (ANSWER_TEXT_CATEGORIES as readonly string[]).includes(category) && category !== "portfolio";
}

export function matchesSearch(item: CommonAnswer, words: string): boolean {
  const text = `${item.question}\n${item.answer}\n${(item.siteScope ?? []).join(" ")}`.toLowerCase();
  return words.toLowerCase().split(/\s+/u).filter(Boolean).every((word) => text.includes(word));
}
