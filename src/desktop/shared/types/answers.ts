import type { AnswerVaultCategory } from "../../../agent-task/answer-vault-types.js";

export type { AnswerVaultCategory as CommonAnswerCategory } from "../../../agent-task/answer-vault-types.js";

/** One question the user answers on many application forms. */
export interface CommonAnswer {
  id: string;
  category: AnswerVaultCategory;
  question: string;
  answer: string;
  /** Host names it is for, such as `careers.example.com`; absent means every site. */
  siteScope?: string[];
  updatedAt: string;
  /** Only for the user to copy: the assistant never sees it and no form is filled with it. */
  copyOnly?: true;
  /** Only the assistant sets a last day; after it the answer is no longer filled in. */
  expired?: true;
}

export interface CommonAnswerInput {
  /** Absent for a new answer. */
  id?: string;
  /** The `updatedAt` the user started editing from. */
  updatedAt?: string;
  category: AnswerVaultCategory;
  question: string;
  answer: string;
  siteScope?: string[];
  /** Takes back a delete of this run: the id the deleted answer had. */
  restore?: string;
}

export interface AnswersDesktopApi {
  list(): Promise<CommonAnswer[]>;
  /** The user wrote it and pressed save, which is the confirmation. */
  save(input: CommonAnswerInput): Promise<CommonAnswer>;
  remove(id: string): Promise<void>;
  /** Asks the model for a first version, from the user's own experiences. Saves nothing. */
  draft(input: { category: AnswerVaultCategory; question: string }): Promise<{ text: string }>;
}
