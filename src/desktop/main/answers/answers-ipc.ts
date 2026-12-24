import type { IpcMain } from "electron";

import { isCopyOnlyAnswer } from "../../../agent-task/answer-vault-copy-only.js";
import type { AnswerVaultStore } from "../../../agent-task/answer-vault-store.js";
import {
  ANSWER_VAULT_CATEGORIES, isAnswerVaultCategory,
  type AnswerVaultCategory, type AnswerVaultEntryV1,
} from "../../../agent-task/answer-vault-types.js";
import type { CommonAnswer, CommonAnswerInput } from "../../shared/types/answers.js";
import type { AnswerDraftService } from "./answer-draft-service.js";

export const ANSWERS_IPC_CHANNELS = [
  "answers:list", "answers:save", "answers:remove", "answers:draft",
] as const;

export function registerAnswersIpc(
  ipc: IpcMain,
  services: () => Promise<{ answers: AnswerVaultStore; drafts: AnswerDraftService }>,
  changed: () => void = () => undefined,
): void {
  /** What was deleted in this run, so that taking it back brings it back as it was. */
  const removed = new Map<string, AnswerVaultEntryV1>();
  ipc.handle("answers:list", async () => listAnswers((await services()).answers));
  ipc.handle("answers:save", async (_event, input) => {
    const saved = await saveAnswer((await services()).answers, answerInput(input), new Date(), removed);
    changed();
    return saved;
  });
  ipc.handle("answers:remove", async (_event, id) => {
    const gone = await (await services()).answers.remove(answerId(id));
    if (gone) removed.set(gone.id, gone);
    changed();
  });
  ipc.handle("answers:draft", async (_event, input) => {
    const record = object(input);
    return { text: await (await services()).drafts.draft({
      category: category(record.category), question: text(record.question),
    }) };
  });
}

export async function listAnswers(store: AnswerVaultStore, now = Date.now()): Promise<CommonAnswer[]> {
  const order = (entry: AnswerVaultEntryV1): number => ANSWER_VAULT_CATEGORIES.indexOf(entry.category);
  return (await store.all())
    .sort((left, right) => order(left) - order(right) || right.confirmedAt.localeCompare(left.confirmedAt))
    .map((entry) => view(entry, now));
}

export async function saveAnswer(
  store: AnswerVaultStore, input: CommonAnswerInput, now = new Date(),
  removed: ReadonlyMap<string, AnswerVaultEntryV1> = new Map(),
): Promise<CommonAnswer> {
  const gone = input.restore === undefined ? undefined : removed.get(input.restore);
  if (gone) {
    // Its sites, day and last day stay: an expired answer does not come back as a current one.
    const { id: _id, ...kept } = gone;
    return view(await store.save(kept), now.getTime());
  }
  const before = input.id ? (await store.all()).find(({ id }) => id === input.id) : undefined;
  const lastDay = before?.expiresAt && Date.parse(before.expiresAt) > now.getTime() ? before.expiresAt : null;
  const entry = await store.save({
    category: input.category, questionKey: input.question, value: input.answer,
    scopeDomains: input.siteScope ?? [], confirmedAt: now.toISOString(), expiresAt: lastDay,
    ...(input.id === undefined ? {} : { id: input.id }),
    ...(input.updatedAt === undefined ? {} : { expectedConfirmedAt: input.updatedAt }),
  });
  return view(entry, now.getTime());
}

function view(entry: AnswerVaultEntryV1, now: number): CommonAnswer {
  return {
    id: entry.id, category: entry.category, question: entry.questionKey, answer: entry.value,
    ...(entry.scopeDomains.length ? { siteScope: [...entry.scopeDomains] } : {}),
    updatedAt: entry.confirmedAt,
    ...(isCopyOnlyAnswer({ question: entry.questionKey, answer: entry.value }) ? { copyOnly: true as const } : {}),
    ...(entry.expiresAt && Date.parse(entry.expiresAt) <= now ? { expired: true as const } : {}),
  };
}

export function answerInput(value: unknown): CommonAnswerInput {
  const record = object(value);
  const siteScope = record.siteScope ?? [];
  if (!Array.isArray(siteScope) || siteScope.length > 100 ||
      siteScope.some((item) => typeof item !== "string" || item.length > 253)) {
    throw new Error("网站地址无效");
  }
  return {
    category: category(record.category), question: text(record.question), answer: text(record.answer),
    siteScope: siteScope as string[],
    ...(record.id === undefined ? {} : { id: answerId(record.id) }),
    ...(typeof record.updatedAt === "string" ? { updatedAt: record.updatedAt.slice(0, 40) } : {}),
    ...(record.restore === undefined ? {} : { restore: answerId(record.restore) }),
  };
}

function answerId(value: unknown): string {
  if (typeof value !== "string" || !value || value.length > 100) throw new Error("没有找到这条常用回答");
  return value;
}

function category(value: unknown): AnswerVaultCategory {
  if (!isAnswerVaultCategory(value)) throw new Error("请选择回答的类别");
  return value;
}

/** The store says what is too long; this only keeps a huge value from being looked at. */
function text(value: unknown): string {
  if (typeof value !== "string" || value.length > 100_000) throw new Error("请填写问题和回答");
  return value;
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("请填写问题和回答");
  return value as Record<string, unknown>;
}
