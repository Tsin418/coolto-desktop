import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { savedApplyDraft } from "../../../apply/saved-apply-draft.js";
import { emptyApplyDraft, type ApplyDraft } from "../../../apply/apply-types.js";
import { renameWithRetry } from "../atomic-rename.js";

export interface ApplyDraftCodec {
  encode(text: string): Uint8Array;
  decode(bytes: Uint8Array): string;
}

/**
 * What the user wrote and chose for each job. It is not part of the job: every new letter would
 * otherwise make the job newer, and approvals that were prepared from it out of date.
 */
export class ApplyDraftStore {
  #drafts: Map<string, ApplyDraft> | undefined;
  /** The file is there but does not open. Applying still works; the file is kept beside a new one. */
  #unreadable = false;
  #work: Promise<unknown> = Promise.resolve();

  public constructor(private readonly path: string, private readonly codec: ApplyDraftCodec) {}

  public get(jdId: string): Promise<ApplyDraft> {
    return this.#inTurn(async () => structuredClone((await this.#load()).get(jdId) ?? emptyApplyDraft(jdId)));
  }

  /** True when there are words for this job; a way or a resume that was only picked is quickly picked again. */
  public async hasText(jdId: string): Promise<boolean> {
    const { messages, referral } = await this.get(jdId);
    return Object.keys(messages).length > 0 || Boolean(referral?.contact || referral?.code);
  }

  /** Fails while the file does not open: a backup must not take that for "nothing written yet". */
  public all(): Promise<ApplyDraft[]> {
    return this.#inTurn(async () => {
      const drafts = await this.#load();
      if (this.#unreadable) throw new Error("投递时写的文字读不出来");
      return structuredClone([...drafts.values()]);
    });
  }

  public change(jdId: string, change: (draft: ApplyDraft) => void): Promise<void> {
    return this.#inTurn(async () => {
      const drafts = await this.#load();
      const draft = structuredClone(drafts.get(jdId) ?? emptyApplyDraft(jdId));
      change(draft);
      await this.#save(new Map(drafts).set(jdId, { ...draft, updatedAt: new Date().toISOString() })).catch((error: unknown) => {
        // The panel shows this below the text.
        throw typeof (error as NodeJS.ErrnoException | null)?.code !== "string" ? error
          : new Error("写的内容没有保存。磁盘可能满了，或文件正被其他程序占用；再改一下会重试。", { cause: error });
      });
    });
  }

  public putAll(drafts: readonly ApplyDraft[]): Promise<void> {
    return this.#inTurn(async () => {
      const next = new Map(await this.#load());
      for (const draft of drafts) next.set(draft.jdId, structuredClone(draft));
      await this.#save(next);
    });
  }

  /** After what is being written now, and out of memory too, so that nothing comes back with the next text. */
  public clearAll(): Promise<void> {
    return this.#inTurn(async () => {
      await rm(dirname(this.path), { recursive: true, force: true, maxRetries: 5 });
      this.#drafts = undefined;
      this.#unreadable = false;
    });
  }

  /** Forgets the texts of jobs that are gone. */
  public keepOnly(jdIds: ReadonlySet<string>): Promise<void> {
    return this.#inTurn(async () => {
      const drafts = await this.#load();
      const kept = new Map([...drafts].filter(([id]) => jdIds.has(id)));
      if (kept.size < drafts.size) await this.#save(kept);
    });
  }

  async #load(): Promise<Map<string, ApplyDraft>> {
    if (this.#drafts) return this.#drafts;
    const bytes = await readFile(this.path).catch((error: unknown) => {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw error;
    });
    if (!bytes) return this.#drafts = new Map();
    let values: unknown;
    try { values = JSON.parse(this.codec.decode(bytes)); } catch { /* kept, see below */ }
    // A later Coolto may keep something else than a list here; that file is kept as well.
    if (!Array.isArray(values)) {
      this.#unreadable = true;
      return new Map();
    }
    const drafts = values.map(savedApplyDraft).filter((draft) => draft !== null);
    return this.#drafts = new Map(drafts.map((draft) => [draft.jdId, draft]));
  }

  async #save(drafts: Map<string, ApplyDraft>): Promise<void> {
    const temporary = `${this.path}.${randomUUID()}.tmp`;
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 });
    try {
      await writeFile(temporary, this.codec.encode(JSON.stringify([...drafts.values()])), { mode: 0o600, flush: true });
      if (this.#unreadable) await renameWithRetry(this.path, `${this.path}.${Date.now()}.unreadable`);
      this.#unreadable = false;
      await renameWithRetry(temporary, this.path);
    } finally {
      await rm(temporary, { force: true });
    }
    this.#drafts = drafts;
  }

  #inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = this.#work.then(work, work);
    this.#work = next.catch(() => undefined);
    return next;
  }
}
