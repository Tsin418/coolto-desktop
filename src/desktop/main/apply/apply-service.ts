import type { AgentDependencies } from "../../../agent/create-agent.js";
import type { ExperienceSearchOptions, ExperienceSearchResult, ExperienceSummary, JdRecord, UserProfile } from "../../../api/types.js";
import { applyFacts, type ApplyFacts, type ApplyFactSource } from "../../../apply/apply-facts.js";
import type { ApplyMessage, ApplyReferral, ApplyResumeChoice, ApplyWay, PostingDelivery } from "../../../apply/apply-types.js";
import { applyTemplates } from "../../../apply/message-template.js";
import { writeApplyText } from "../../../apply/message-writer.js";
import { emailsInPosting } from "../../../apply/posting-delivery.js";
import { jobDelivery } from "../../../job-assets/job-delivery.js";
import { mailDraftLink } from "../../shared/mail-draft-link.js";
import type { ApplyPackage, ApplyWriteInput, ApplyWriteResult } from "../../shared/types/apply.js";
import type { ApplyDraftStore } from "./apply-draft-store.js";

export interface ApplyServiceSources {
  jd(jdId: string): Promise<JdRecord>;
  saveDelivery(jdId: string, delivery: PostingDelivery): Promise<void>;
  saveLink?(jdId: string, link: string): Promise<void>;
  profile(): Promise<UserProfile>;
  experiences(options: ExperienceSearchOptions): Promise<ExperienceSearchResult>;
  /** The words of the chosen resume. */
  resumeText(resume: ApplyResumeChoice): Promise<ApplyFactSource>;
  drafts: ApplyDraftStore;
  model(): Pick<AgentDependencies, "model" | "streamFn">;
  openMail(url: string): Promise<void>;
  /** Who referred the user to this company before, from the records. */
  referralBefore?(company: string): Promise<ApplyReferral | undefined>;
}

const PAGE = 100;

/** Applying to one job: what is ready for it, and what the user wrote and chose. */
export class ApplyService {
  readonly #writing = new Map<string, AbortController>();

  public constructor(private readonly sources: ApplyServiceSources) {}

  public async get(jdId: string): Promise<ApplyPackage> {
    const [jd, draft] = await Promise.all([this.sources.jd(jdId), this.sources.drafts.get(jdId)]);
    const facts = await this.#facts(jd);
    const { words, attachmentName } = applyTemplates(facts);
    // Not knowing it does not stop anybody from applying.
    const referral = draft.referral ?? await this.sources.referralBefore?.(jd.company ?? "").catch(() => undefined);
    return { draft, templates: words, attachmentName, emails: emailsInPosting(jd.rawText),
      ...(facts.name?.trim() ? {} : { unnamed: true }), ...(referral ? { referral } : {}) };
  }

  public async saveMessage(jdId: string, way: ApplyWay, message: Omit<ApplyMessage, "updatedAt"> | null): Promise<void> {
    await this.sources.jd(jdId);
    await this.sources.drafts.change(jdId, (draft) => {
      if (message) draft.messages[way] = { ...message, updatedAt: new Date().toISOString() };
      else delete draft.messages[way];
    });
  }

  public async saveChoice(jdId: string, choice: { way?: ApplyWay; resume?: ApplyResumeChoice; referral?: ApplyReferral }): Promise<void> {
    await this.sources.jd(jdId);
    await this.sources.drafts.change(jdId, (draft) => { Object.assign(draft, choice); });
  }

  public async saveLink(jdId: string, link: string): Promise<void> {
    await this.sources.saveLink?.(jdId, link);
  }

  public saveDelivery(jdId: string, delivery: PostingDelivery): Promise<void> {
    return this.sources.saveDelivery(jdId, delivery);
  }

  public async write(input: ApplyWriteInput): Promise<ApplyWriteResult> {
    this.cancelWrite(input.requestId);
    const stop = new AbortController();
    this.#writing.set(input.requestId, stop);
    try {
      const facts = await this.#facts(await this.sources.jd(input.jdId), input.resume);
      if (!facts.sources.some(({ text }) => text.length > 40)) {
        throw new Error("还没有可以参考的经历。先选一份简历，或在「资料」里添加经历");
      }
      stop.signal.throwIfAborted();
      const { way, wish, current } = input;
      return await writeApplyText(this.sources.model(), { facts, way, wish, current }, stop.signal);
    } finally {
      if (this.#writing.get(input.requestId) === stop) this.#writing.delete(input.requestId);
    }
  }

  public cancelWrite(requestId: string): void {
    this.#writing.get(requestId)?.abort(new Error("已停止"));
  }

  /** The recipient is one the posting names. The user reads the mail and sends it. */
  public async openMail(jdId: string, to: string | null, subject: string, body: string): Promise<{ withBody: boolean }> {
    const { rawText } = await this.sources.jd(jdId);
    const address = to === null ? "" : emailsInPosting(rawText).find((item) => item.toLowerCase() === to.toLowerCase());
    if (address === undefined) throw new Error("收件邮箱只能选岗位描述里写着的。要改邮箱，请先编辑岗位描述");
    const { url, withBody } = mailDraftLink(subject, body, address);
    await this.sources.openMail(url);
    return { withBody };
  }

  /** Reads the resume itself only when there are no experiences to write from. */
  async #facts(jd: JdRecord, resume?: ApplyResumeChoice | null): Promise<ApplyFacts> {
    const [profile, experiences] = await Promise.all([this.sources.profile(), this.#experiences()]);
    const text = resume && !experiences.length ? await this.sources.resumeText(resume) : undefined;
    return applyFacts({ jd, delivery: jobDelivery(jd).delivery, profile, experiences, resume: text });
  }

  async #experiences(): Promise<ExperienceSummary[]> {
    const all: ExperienceSummary[] = [];
    let cursor: string | null | undefined;
    do {
      const page = await this.sources.experiences({ limit: PAGE, ...(cursor ? { cursor } : {}) });
      all.push(...page.items);
      cursor = page.items.length ? page.nextCursor : null;
    } while (cursor && all.length < 1_000);
    return all;
  }
}
