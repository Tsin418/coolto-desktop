import type { AgentHarnessStateRepository } from "./agent-harness-state-repository.js";
import { isCopyOnlyAnswer } from "./answer-vault-copy-only.js";
import { answerSlotKey, isNewer, newestPerAnswerSlot } from "./answer-vault-key.js";
import { ANSWER_REFUSED, refusedAnswerWords } from "./answer-vault-rules.js";
import {
  ANSWER_QUESTION_LIMIT,
  ANSWER_TEXT_LIMIT,
  type AnswerVaultCategory,
  type AnswerVaultEntryV1,
  type AnswerVaultWriteInputV1,
} from "./answer-vault-types.js";
import { canonicalHash } from "./canonical-hash.js";
import type { JsonValue } from "./json-types.js";
import { uuidV7 } from "./uuid-v7.js";

export class AnswerVaultStore {
  public constructor(
    private readonly ownerId: string,
    private readonly repository: AgentHarnessStateRepository,
  ) {}

  public upsert(input: AnswerVaultWriteInputV1 & {
    confirmedAt: string;
  }): Promise<AnswerVaultEntryV1> {
    validate(input);
    return this.repository.update((state) => {
      const { content, contentHash } = storedContent(input);
      const slot = answerSlotKey(content);
      const matches = state.answerVault.filter((entry) =>
        entry.ownerId === this.ownerId && answerSlotKey(entry) === slot);
      const existing = matches.reduce<AnswerVaultEntryV1 | undefined>(
        (newest, entry) => !newest || isNewer(entry, newest) ? entry : newest,
        undefined,
      );
      if (existing) {
        // Older files may hold the same question twice; the new answer supersedes both.
        state.answerVault = state.answerVault.filter((entry) =>
          entry === existing || !matches.includes(entry));
        Object.assign(existing, content, { contentHash });
        return existing;
      }
      const entry: AnswerVaultEntryV1 = {
        version: 1, id: uuidV7(), ownerId: this.ownerId,
        ...content, contentHash,
      };
      state.answerVault.push(entry);
      return entry;
    });
  }

  /**
   * What the user writes on the page. Unlike upsert it never replaces another answer to the
   * same question unasked: with an id it changes that one, without an id the question is new.
   */
  public save(input: AnswerVaultWriteInputV1 & {
    confirmedAt: string; id?: string; expectedConfirmedAt?: string;
  }): Promise<AnswerVaultEntryV1> {
    validate(input);
    return this.repository.update((state) => {
      const mine = state.answerVault.filter((entry) => entry.ownerId === this.ownerId);
      const current = input.id === undefined
        ? undefined : mine.find((entry) => entry.id === input.id);
      if (input.id !== undefined && !current) throw new Error("这条回答已经被删除。再保存一次，会作为新回答存下来");
      if (current && input.expectedConfirmedAt !== undefined &&
          current.confirmedAt !== input.expectedConfirmedAt) {
        throw new Error("这条回答刚刚在别处改过。再保存一次会换成你写的，点「取消」可以看到改过的版本");
      }
      const { content, contentHash } = storedContent(input);
      const slot = answerSlotKey(content);
      const before = current && answerSlotKey(current);
      if (slot !== before && mine.some((entry) => answerSlotKey(entry) === slot)) {
        throw new Error("这个问题已经保存过回答，请直接修改那一条");
      }
      const entry: AnswerVaultEntryV1 = {
        version: 1, id: current?.id ?? uuidV7(), ownerId: this.ownerId, ...content, contentHash,
      };
      state.answerVault = [
        ...state.answerVault.filter((item) => !mine.includes(item) || answerSlotKey(item) !== before),
        entry,
      ];
      return entry;
    });
  }

  /** The answer with this id and any older copy of it; undefined when it is already gone. */
  public remove(id: string): Promise<AnswerVaultEntryV1 | undefined> {
    return this.repository.update((state) => {
      const mine = state.answerVault.filter((entry) => entry.ownerId === this.ownerId);
      const target = mine.find((entry) => entry.id === id);
      if (!target) return undefined;
      const slot = answerSlotKey(target);
      state.answerVault = state.answerVault.filter((entry) =>
        !mine.includes(entry) || answerSlotKey(entry) !== slot);
      return target;
    });
  }

  /** Every answer with its site scope and expiry, for the user's own data export. */
  public all(): Promise<AnswerVaultEntryV1[]> {
    return this.repository.read((state) => newestPerAnswerSlot(
      state.answerVault.filter((entry) => entry.ownerId === this.ownerId),
    ));
  }

  /** Throws for what cannot be saved; otherwise the answer that saving would take the place of. */
  public async validate(input: AnswerVaultWriteInputV1): Promise<AnswerVaultEntryV1 | undefined> {
    const next = { ...input, confirmedAt: new Date().toISOString() };
    validate(next);
    const slot = answerSlotKey(storedContent(next).content);
    return (await this.all()).find((entry) => answerSlotKey(entry) === slot);
  }

  /**
   * What the assistant reads. Copy-only answers and ones an earlier version kept although they
   * are refused now are left out.
   *
   * Without a domain only answers with no site scope are returned: an answer
   * the user approved for one site must not leak into other sites.
   */
  public list(input: {
    category?: AnswerVaultCategory;
    domain?: string;
    now?: number;
  } = {}): Promise<AnswerVaultEntryV1[]> {
    const now = input.now ?? Date.now();
    const domain = input.domain
      ? normalizeDomains([input.domain])[0]
      : undefined;
    return this.repository.read((state) => newestPerAnswerSlot(
      state.answerVault.filter((entry) => entry.ownerId === this.ownerId),
    ).filter((entry) =>
      (!input.category || entry.category === input.category) && forAssistant(entry) &&
      (!entry.expiresAt || Date.parse(entry.expiresAt) > now) &&
      (entry.scopeDomains.length === 0 || (domain !== undefined &&
        entry.scopeDomains.some((value) => domain === value || domain.endsWith(`.${value}`)))),
    ));
  }
}

export function forAssistant(entry: Pick<AnswerVaultEntryV1, "category" | "questionKey" | "value">): boolean {
  const said = { category: entry.category, question: entry.questionKey, answer: entry.value };
  return !isCopyOnlyAnswer(said) && refusedAnswerWords(said) === undefined;
}

function storedContent(input: AnswerVaultWriteInputV1 & { confirmedAt: string }) {
  const content = {
    category: input.category,
    questionKey: input.questionKey.trim(),
    value: input.value.trim(),
    scopeDomains: normalizeDomains(input.scopeDomains),
    source: "user_confirmed" as const,
    confirmedAt: input.confirmedAt,
    expiresAt: input.expiresAt ?? null,
  };
  return { content, contentHash: canonicalHash(content as unknown as JsonValue) };
}

function validate(input: AnswerVaultWriteInputV1 & { confirmedAt: string }): void {
  const question = input.questionKey.trim();
  const answer = input.value.trim();
  if (!question || !answer) throw new Error("请填写问题和回答");
  if (question.length > ANSWER_QUESTION_LIMIT || answer.length > ANSWER_TEXT_LIMIT) {
    throw new Error(`问题最多 ${ANSWER_QUESTION_LIMIT} 字，回答最多 ${ANSWER_TEXT_LIMIT} 字`);
  }
  const confirmedAt = Date.parse(input.confirmedAt);
  if (!Number.isFinite(confirmedAt)) throw new Error("常用回答的确认时间无效");
  if (input.expiresAt) {
    const expiresAt = Date.parse(input.expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt <= confirmedAt) {
      throw new Error("常用回答的到期时间必须晚于现在");
    }
  }
  if (refusedAnswerWords({ category: input.category, question, answer }) !== undefined) {
    throw new Error(ANSWER_REFUSED);
  }
}

function normalizeDomains(values: string[]): string[] {
  return [...new Set(values.map((value) => {
    const domain = value.trim().toLowerCase();
    if (!domain || /[/:\s]/u.test(domain)) throw new Error(`网站地址无效：${value}`);
    return domain;
  }))].sort();
}
