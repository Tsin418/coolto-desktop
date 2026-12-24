/** What the fill window shows and may do. It keeps no data of its own: all of it is read again. */
import type { ExperienceSummary, UserProfile } from "../../../api/types.js";
import { answersForPage } from "../../../apply/answers-for-page.js";
import { formatDate, type DateStyle } from "../../../fill-pad/date-styles.js";
import { contactSection, experienceSections } from "../../../fill-pad/pad-sections.js";
import type { JobRepositorySnapshot } from "../../../job-assets/repository-types.js";
import type { CommonAnswer } from "../../shared/types/answers.js";
import type { ApplyPackage, ApplyResumeChoice } from "../../shared/types/apply.js";
import type {
  FillPadAnswer, FillPadJobInput, FillPadRecorded, FillPadRecordNotice, FillPadRecordResult, FillPadView,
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
const JOB_CHANGED = "岗位已经换了，请再核对一次";
/** `at`: when it was saved; without it, it still is being saved. */
interface Recording { jdId: string; at?: number; done: Promise<FillPadRecordResult> }
type Values = ReadonlyMap<string, { value: string; date?: true }>;

export class FillPadService {
  #input: FillPadJobInput | undefined;
  #job: PadJob | undefined;
  #values: Values = new Map();
  #turn = 0;
  #reading: Promise<unknown> | undefined;
  #recorded: PadRecorded & { input: FillPadJobInput; undone: boolean } | undefined;
  #recording: Recording | undefined;
  #undoing: Promise<void> | undefined;

  public constructor(
    private readonly sources: FillPadSources,
    private readonly told: (record: FillPadRecordNotice) => void,
  ) {}

  public setJob(input: FillPadJobInput): void {
    if (input.jdId !== this.#input?.jdId) this.#job = undefined;
    this.#input = input;
  }

  /** Once the window is closed nothing is kept: the next one may be opened for something else. */
  public clear(): void {
    this.#turn += 1;
    this.#reading = undefined;
    this.#input = undefined;
    this.#job = undefined;
    this.#values = new Map();
    this.#recorded = undefined;
    this.#recording = undefined;
  }

  public view(): Promise<FillPadView> {
    const reading = this.#read(++this.#turn);
    this.#reading = reading;
    const done = (): void => { if (this.#reading === reading) this.#reading = undefined; };
    void reading.then(done, done);
    return reading;
  }

  async #read(turn: number): Promise<FillPadView> {
    const [profile, experiences, answers, job] = await Promise.all([
      this.sources.profile(), this.sources.experiences(),
      // One unreadable source must not take the rest away.
      this.sources.answers().catch(() => []), this.#readJob().catch(() => undefined),
    ]);
    const sections = [contactSection(profile), ...experienceSections(experiences)];
    const usable = answersForPage(answers, job?.jd.sourceUrl ?? null);
    const values = new Map<string, { value: string; date?: true }>();
    for (const item of [...job?.view.items ?? [], ...sections.flatMap(({ groups }) => groups.flatMap(({ items }) => items))]) {
      values.set(item.id, { value: item.value!, ...(item.date ? { date: true as const } : {}) });
    }
    const listed: FillPadAnswer[] = usable.map((answer) => {
      const id = `answer:${answer.id}`;
      values.set(id, { value: answer.answer });
      return {
        id, label: answer.question,
        ...(answer.copyOnly ? { covered: true as const, search: answer.question }
          : { value: answer.answer, search: `${answer.question}\n${answer.answer}` }),
      };
    });
    // A slow read that ends after a newer one, or after the window was closed, must not bring back the job before.
    if (turn === this.#turn) {
      this.#job = job;
      this.#values = values;
    }
    const recorded: FillPadRecorded | undefined = this.#recorded && {
      jdId: this.#recorded.jdId, applicationId: this.#recorded.applicationId, name: this.#recorded.name, undone: this.#recorded.undone,
    };
    return {
      ...(job ? { job: job.view } : {}), sections, answers: listed,
      otherSiteAnswers: answers.filter(({ expired }) => !expired).length - usable.length,
      ...(recorded ? { recorded } : {}),
    };
  }

  public async copy(id: string, style: DateStyle): Promise<void> {
    const item = await this.#value(id);
    this.sources.writeText(item.date ? formatDate(item.value, style) : item.value);
  }

  public async reveal(id: string): Promise<string> {
    return (await this.#value(id)).value;
  }

  public async copyResume(jdId: string): Promise<{ filename: string; shown: boolean }> {
    await this.#settled();
    const job = this.#job;
    if (job?.view.jdId !== jdId) throw new Error(JOB_CHANGED);
    if (!job.resume) throw new Error("请先选一份简历");
    return this.sources.copyResume(jdId, job.resume.choice, job.attachmentName);
  }

  public record(input: { jdId: string; again: boolean; company?: string }): Promise<FillPadRecordResult> {
    const last = this.#recording;
    // A double click must not make two records, also when the second one arrives late or saving is slow.
    if (last?.jdId === input.jdId && (last.at === undefined || Date.now() - last.at < DOUBLE_CLICK_MS)) return last.done;
    const done = this.#record(input);
    const entry: Recording = { jdId: input.jdId, done };
    this.#recording = entry;
    const forget = (): void => { if (this.#recording === entry) this.#recording = undefined; };
    // Nothing was saved: the next click starts over.
    void done.then((result) => { if (result.status === "recorded") entry.at = Date.now(); else forget(); }, forget);
    return done;
  }

  public undo(): Promise<void> {
    this.#undoing ??= this.#undo().finally(() => { this.#undoing = undefined; });
    return this.#undoing;
  }

  async #record(input: { jdId: string; again: boolean; company?: string }): Promise<FillPadRecordResult> {
    // The window may still show the job before.
    const chosen = this.#input;
    if (chosen?.jdId !== input.jdId) throw new Error(JOB_CHANGED);
    const job = await this.#readJob();
    if (!job) throw new Error("这个岗位已经不在了，可能刚被删除。");
    const { record, ...result } = await recordFromPad(this.sources.records, job, input);
    if (record) {
      // Closed meanwhile: there is no window to show it in.
      if (this.#input) this.#recorded = { ...record, input: chosen, undone: false };
      this.told({ jdId: record.jdId, applicationId: record.applicationId, name: record.name });
    }
    return result as FillPadRecordResult;
  }

  async #undo(): Promise<void> {
    const record = this.#recorded;
    if (!record || record.undone) return;
    const { applications } = await this.sources.snapshot();
    // Deleted on the applications page meanwhile, there is nothing left to take back.
    if (applications.some(({ id }) => id === record.applicationId)) await undoFromPad(this.sources.records, record);
    record.undone = true;
    this.#recording = undefined;
    // Back to the job as it was, to record it again if the undo was a slip.
    if (this.#input && this.#input.jdId !== record.jdId) this.setJob(record.input);
    this.told({ jdId: record.jdId, applicationId: record.applicationId, name: record.name, undone: true });
  }

  async #readJob(): Promise<PadJob | undefined> {
    const input = this.#input;
    if (!input) return undefined;
    const [snapshot, ready] = await Promise.all([this.sources.snapshot(), this.sources.ready(input.jdId)]);
    return padJob(input, snapshot, ready);
  }

  /** A click on the window reads everything again first, so a text changed a moment ago is not copied as it was. */
  async #settled(): Promise<void> {
    while (this.#reading) await this.#reading.catch(() => undefined);
  }

  async #value(id: string): Promise<{ value: string; date?: true }> {
    await this.#settled();
    const item = this.#values.get(id);
    if (!item) throw new Error("这一项已经改过了，请重试");
    return item;
  }
}

