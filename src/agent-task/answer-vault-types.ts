/** Facts have one short value; the other questions are answered in the user's own sentences. */
export const ANSWER_FACT_CATEGORIES = [
  "work_authorization", "visa", "relocation", "languages",
  "availability", "salary_range",
] as const;
export const ANSWER_TEXT_CATEGORIES = [
  "self_introduction", "motivation", "strengths", "career_plan", "portfolio", "other",
] as const;
export const ANSWER_VAULT_CATEGORIES = [
  ...ANSWER_FACT_CATEGORIES, ...ANSWER_TEXT_CATEGORIES,
] as const;

export type AnswerVaultCategory = typeof ANSWER_VAULT_CATEGORIES[number];

export const ANSWER_CATEGORY_LABELS: Record<AnswerVaultCategory, string> = {
  self_introduction: "自我介绍", motivation: "为什么加入", strengths: "优势与不足",
  career_plan: "职业规划", portfolio: "作品链接", availability: "到岗时间",
  salary_range: "期望薪资", work_authorization: "工作许可", visa: "签证",
  relocation: "异地工作", languages: "语言能力", other: "其他",
};

/** A question fits a label; an answer fits the longest box of a usual form. */
export const ANSWER_QUESTION_LIMIT = 500;
export const ANSWER_TEXT_LIMIT = 4_000;

export function isAnswerVaultCategory(
  value: unknown,
): value is AnswerVaultCategory {
  return typeof value === "string" &&
    ANSWER_VAULT_CATEGORIES.includes(value as AnswerVaultCategory);
}

export interface AnswerVaultWriteInputV1 {
  category: AnswerVaultCategory;
  questionKey: string;
  value: string;
  scopeDomains: string[];
  expiresAt?: string | null;
}

export interface AnswerVaultEntryV1 {
  version: 1;
  id: string;
  ownerId: string;
  category: AnswerVaultCategory;
  questionKey: string;
  value: string;
  scopeDomains: string[];
  source: "user_confirmed";
  confirmedAt: string;
  expiresAt: string | null;
  contentHash: string;
}
