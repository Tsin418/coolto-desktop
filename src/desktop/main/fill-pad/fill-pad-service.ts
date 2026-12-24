/** What the fill window shows and may do. It keeps no data of its own: all of it is read again. */
import type { ExperienceSummary, UserProfile } from "../../../api/types.js";
import { answersForPage } from "../../../apply/answers-for-page.js";
import { formatDate, type DateStyle } from "../../../fill-pad/date-styles.js";
import { contactSection, experienceSections } from "../../../fill-pad/pad-sections.js";
import type { JobRepositorySnapshot } from "../../../job-assets/repository-types.js";
import type { CommonAnswer } from "../../shared/types/answers.js";
import type { ApplyPackage, ApplyResumeChoice } from "../../shared/types/apply.js";
import type {
  FillPadAnswer, FillPadJobInput, FillPadRecorded, FillPadRecordResult, FillPadView,
} from "../../shared/types/fill-pad.js";
import { padJob, type PadJob } from "./fill-pad-job.js";
import { recordFromPad, undoFromPad, type PadRecorded, type PadRecordSources } from "./fill-pad-record.js";

export interface FillPadSources {
  profile(): Promise<UserProfile>;
  experiences(): Promise<ExperienceSummary[]>;
  answers(): Promise<CommonAnswer[]>;
  snapshot(): Promise<JobRepositorySnapshot>;
  ready(jdId: string): Promise<ApplyPackage>;
  records: PadRecordSources;
  copyResume(jdId: string, resume: ApplyResumeChoice, name: string): Promise<{ filename: string; shown: boolean }>;
  writeText(value: string): void;
}

const DOUBLE_CLICK_MS = 3_000;

export class FillPadService {
  #input: FillPadJobInput | undefined;
  #job: PadJob | undefined;
  #values = new Map<string, { value: string; date?: true }>();
  #recorded: PadRecorded & { undone: boolean } | undefined;
  #recording: { jdId: string; at: number; done: Promise<FillPadRecordResult> } | undefined;
  #undoing: Promise<void> | undefined;

  public constructor(
    private readonly sources: FillPadSources,
    private readonly recorded: (record: { jdId: string; applicationId: string; name: string }) => void,
  ) {}

  public setJob(input: FillPadJobInput): void {
    if (input.jdId !== this.#input?.jdId) this.#job = undefined;
    this.#input = input;
  }

  /** After the data was cleared nothing of it may be left here. */
  public clear(): void {
    this.#input = undefined;
    this.#job = undefined;
    this.#values.clear();
    this.#recorded = undefined;
    this.#recording = undefined;
  }

  public async view(): Promise<FillPadView> {
    const [profile, experiences, answers, job] = await Promise.all([
      this.sources.profile(), this.sources.experiences(),
      // One unreadable source must not take the rest away.
      this.sources.answers().catch(() => []), this.#readJob().catch(() => undefined),
    ]);
    this.#job = job;
    const sections = [contactSection(profile), ...experienceSections(experiences)];
    const usable = answersForPage(answers, job?.url ?? null);
    this.#values = new Map();
    for (const item of [...job?.view.items ?? [], ...sections.flatMap(({ groups }) => groups.flatMap(({ items }) => items))]) {
      this.#values.set(item.id, { value: item.value!, ...(item.date ? { date: true as const } : {}) });
    }
    const listed: FillPadAnswer[] = usable.map((answer) => {
      const id = `answer:${answer.id}`;
      this.#values.set(id, { value: answer.answer });
      return {
        id, label: answer.question,
        ...(answer.copyOnly ? { covered: true as const, search: answer.question }
          : { value: answer.answer, search: `${answer.question}\n${answer.answer}` }),
      };
    });
    const recorded: FillPadRecorded | undefined = this.#recorded && {
      applicationId: this.#recorded.applicationId, name: this.#recorded.name, undone: this.#recorded.undone,
    };
    return {
      ...(job ? { job: job.view } : {}), sections, answers: listed,
      otherSiteAnswers: answers.filter(({ expired }) => !expired).length - usable.length,
      ...(recorded ? { recorded } : {}),
    };
  }

  public copy(id: string, style: DateStyle): void {
    const item = this.#value(id);
    this.sources.writeText(item.date ? formatDate(item.value, style) : item.value);
  }

  public reveal(id: string): string {
    return this.#value(id).value;
  }

  public async copyResume(): Promise<{ filename: string; shown: boolean }> {
    const job = this.#job;
    if (!job?.resume) throw new Error("请先选一份简历");
    return this.sources.copyResume(job.view.jdId, job.resume.choice, job.ready.attachmentName);
  }

  public record(input: { jdId: string; again: boolean; company?: string }): Promise<FillPadRecordResult> {
    const last = this.#recording;
    // A double click must not make two records, also when the second one arrives late.
    if (last?.jdId === input.jdId && Date.now() - last.at < DOUBLE_CLICK_MS) return last.done;
    const done = this.#record(input);
    const entry = { jdId: input.jdId, at: Date.now(), done };
    this.#recording = entry;
    const forget = (): void => { if (this.#recording === entry) this.#recording = undefined; };
    // Nothing was saved: the next click starts over.
    void done.then((result) => { if (result.status !== "recorded") forget(); }, forget);
    return done;
  }

  public undo(): Promise<void> {
    this.#undoing ??= this.#undo().finally(() => { this.#undoing = undefined; });
    return this.#undoing;
  }

  async #record(input: { jdId: string; again: boolean; company?: string }): Promise<FillPadRecordResult> {
    // The window may still show the job before.
    if (this.#input?.jdId !== input.jdId) throw new Error("岗位已经换了，请再核对一次");
    const job = await this.#readJob();
    if (!job) throw new Error("这个岗位已经不在了，可能刚被删除。");
    const { record, ...result } = await recordFromPad(this.sources.records, job, input);
    if (record) {
      this.#recorded = { ...record, undone: false };
      this.recorded({ jdId: record.jdId, applicationId: record.applicationId, name: record.name });
    }
    return result as FillPadRecordResult;
  }

  async #undo(): Promise<void> {
    const record = this.#recorded;
    if (!record || record.undone) return;
    await undoFromPad(this.sources.records, record);
    record.undone = true;
    this.#recording = undefined;
    // Back to the job, to record it again if the undo was a slip.
    if (this.#input?.jdId !== record.jdId) this.setJob({ jdId: record.jdId });
  }

  async #readJob(): Promise<PadJob | undefined> {
    const input = this.#input;
    if (!input) return undefined;
    const [snapshot, ready] = await Promise.all([this.sources.snapshot(), this.sources.ready(input.jdId)]);
    return padJob(input, snapshot, ready);
  }

  #value(id: string): { value: string; date?: true } {
    const item = this.#values.get(id);
    if (!item) throw new Error("这一项已经改过了，请重试");
    return item;
  }
}

