import type { AgentHarnessStateRepository } from "./agent-harness-state-repository.js";
import { answerSlotKey, isNewer, newestPerAnswerSlot } from "./answer-vault-key.js";
import type {
  AnswerVaultCategory,
  AnswerVaultEntryV1,
  AnswerVaultWriteInputV1,
} from "./answer-vault-types.js";
import { canonicalHash } from "./canonical-hash.js";
import type { JsonValue } from "./json-types.js";
import {
  matchesPersonalHistoryField,
  normalizeSensitiveText,
  SENSITIVE_IDENTITY_FIELD,
} from "./sensitive-field-patterns.js";
import { uuidV7 } from "./uuid-v7.js";

/** Vault-only extras on top of the shared EEO/identity/criminal-history list. */
const VAULT_ONLY_FORBIDDEN = /(sex|password|passcode|otp|one.?time|验证码|密码|legal attestation|background check|signature)/iu;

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
      const content = {
        category: input.category,
        questionKey: input.questionKey.trim(),
        value: input.value.trim(),
        scopeDomains: normalizeDomains(input.scopeDomains),
        source: "user_confirmed" as const,
        confirmedAt: input.confirmedAt,
        expiresAt: input.expiresAt ?? null,
      };
      const contentHash = canonicalHash(content as unknown as JsonValue);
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

  public async validate(input: AnswerVaultWriteInputV1): Promise<void> {
    validate({ ...input, confirmedAt: new Date().toISOString() });
    normalizeDomains(input.scopeDomains);
  }

  /**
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
      (!input.category || entry.category === input.category) &&
      (!entry.expiresAt || Date.parse(entry.expiresAt) > now) &&
      (entry.scopeDomains.length === 0 || (domain !== undefined &&
        entry.scopeDomains.some((value) => domain === value || domain.endsWith(`.${value}`)))),
    ));
  }
}

function validate(input: AnswerVaultWriteInputV1 & { confirmedAt: string }): void {
  const questionKey = input.questionKey.trim();
  const value = input.value.trim();
  if (!questionKey || !value) throw new Error("Answer Vault 问题和值不能为空");
  if (questionKey.length > 500 || value.length > 2_000) {
    throw new Error("Answer Vault 问题或答案超出长度限制");
  }
  const confirmedAt = Date.parse(input.confirmedAt);
  if (!Number.isFinite(confirmedAt)) throw new Error("Answer Vault 确认时间无效");
  if (input.expiresAt) {
    const expiresAt = Date.parse(input.expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt <= confirmedAt) {
      throw new Error("Answer Vault 到期时间必须晚于确认时间");
    }
  }
  const text = normalizeSensitiveText(`${questionKey}\n${value}`);
  if (SENSITIVE_IDENTITY_FIELD.test(text) || matchesPersonalHistoryField(text) ||
      VAULT_ONLY_FORBIDDEN.test(text)) {
    throw new Error("该字段属于 EEO/身份/法律/密码/OTP 禁存范围");
  }
}

function normalizeDomains(values: string[]): string[] {
  return [...new Set(values.map((value) => {
    const domain = value.trim().toLowerCase();
    if (!domain || domain.includes("/") || domain.includes(":")) {
      throw new Error(`无效 Answer Vault domain：${value}`);
    }
    return domain;
  }))].sort();
}
