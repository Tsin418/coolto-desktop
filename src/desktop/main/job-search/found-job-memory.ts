/** The found jobs the renderer may name by id, and the full text of each; it never hands back a job itself. */
import type { CompanyBoards } from "../../../job-search/board-reader.js";
import { JobSourceError, type PoliteJobFetcher } from "../../../job-search/job-reader.js";
import { JOB_GONE } from "../../../job-search/job-text.js";
import { jobSearchSource } from "../../../job-search/sources/index.js";
import type { FoundJob } from "../../../job-search/types.js";
import type { SearchStateHolder } from "./search-state-holder.js";

const MAX_REMEMBERED = 4_000;

export class FoundJobMemory {
  readonly #jobs = new Map<string, FoundJob>();

  public constructor(private readonly deps: { state: SearchStateHolder; boards: CompanyBoards; fetcher: PoliteJobFetcher }) {}

  public remember(job: FoundJob): void {
    // A text that was read in full is not replaced by the summary of a later search.
    if (!job.complete && this.#jobs.get(job.id)?.complete) return;
    this.#jobs.delete(job.id);
    this.#jobs.set(job.id, job);
    if (this.#jobs.size > MAX_REMEMBERED) this.#jobs.delete(this.#jobs.keys().next().value!);
  }

  /** One of this session, else one that is kept with a company or a cut off batch. */
  public async find(id: string): Promise<FoundJob> {
    const kept = async () => {
      const { companies, unsaved = [] } = await this.deps.state.load();
      return [...companies.flatMap(({ jobs }) => jobs), ...unsaved].find((known) => known.id === id);
    };
    const job = this.#jobs.get(id) ?? await kept();
    if (!job) throw new Error("这个岗位的内容已经不在了，请重新搜索");
    return job;
  }

  public async complete(job: FoundJob): Promise<FoundJob> {
    if (job.complete) return job;
    const { boards, fetcher } = this.deps;
    const source = jobSearchSource(job.source);
    const { companies, companyFilter } = await this.deps.state.load();
    const company = source ? undefined : companies.find(({ id }) => id === job.source);
    // Kept by a cut off batch and unfollowed since: nobody can read the rest of its text now.
    if (!source && !company) throw new Error("这个岗位的内容已经不在了，请重新搜索");
    const reading = source?.detail ? source.detail(job, fetcher.reader(source.hosts))
      : company ? boards.detail(job, company.provider, company.sourceKey, companyFilter) : Promise.resolve(job);
    const complete = await reading.catch((cause: unknown) => {
      // The address of the job is ours, not one the user could correct.
      throw cause instanceof JobSourceError && (cause.status === 404 || cause.status === 410) ? new Error(JOB_GONE, { cause }) : cause;
    });
    this.remember(complete);
    return complete;
  }
}
