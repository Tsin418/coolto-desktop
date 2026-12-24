/** The job search of one user: asks public sources, keeps followed companies, saves what is picked. */
import type { CompanyBoards } from "../../../job-search/board-reader.js";
import { type FollowedCompany, followed, MAX_FOLLOWED, withReading } from "../../../job-search/followed-companies.js";
import type { BoardAddress } from "../../../job-search/boards/board-address.js";
import { nameFromKey } from "../../../job-search/boards/types.js";
import { KNOWN_COMPANIES } from "../../../job-search/company-list.js";
import type { PoliteJobFetcher } from "../../../job-search/job-reader.js";
import { failureText, type JobSearch, type SearchSnapshot } from "../../../job-search/search.js";
import { MAX_DISMISSED, type SavedSearchState, savedSearchState, type SearchStateStore } from "../../../job-search/search-state.js";
import { jobSearchSource } from "../../../job-search/sources/index.js";
import type { FoundJob, JobSearchQuery } from "../../../job-search/types.js";
import type { FoundJobView, JobBoardView, JobSearchResult, JobSearchState, SaveFoundJobsResult } from "../../shared/types.js";
import { boardView, jobView, resultView, stateView, type ViewContext } from "./job-search-views.js";
import { savedJobsByUrl, saveFoundJobs, type JobLibrary } from "./saved-jobs.js";

export interface JobSearchDeps {
  search: JobSearch;
  boards: CompanyBoards;
  fetcher: PoliteJobFetcher;
  store: SearchStateStore;
  library: JobLibrary;
  /** False once this user's data was cleared or closed: nothing may be written any more. */
  isOpen(): boolean;
  onChanged(state: JobSearchState): void;
  now?(): Date;
}

const MAX_REMEMBERED = 4_000;
/** One failed check is repeated by the next one, not at once. */
const CHECK_EVERY_MS = 6 * 60 * 60_000;

export class JobSearchService {
  /** Jobs the renderer may name by id; it never hands back the job itself. */
  readonly #jobs = new Map<string, FoundJob>();
  #state: Promise<SavedSearchState> | undefined;
  #writing: Promise<void> = Promise.resolve();
  #running: AbortController | undefined;
  #checking = 0;
  /** The latest search, for a page that is opened again. */
  #last: { query: JobSearchQuery; snapshot: SearchSnapshot } | undefined;

  public constructor(private readonly deps: JobSearchDeps) {}

  public async state(): Promise<JobSearchState> {
    const state = await this.#load();
    return stateView(state, await this.#context(state), this.#checking > 0);
  }

  public async search(
    query: JobSearchQuery, refresh: boolean, onProgress: (result: JobSearchResult) => void,
  ): Promise<JobSearchResult> {
    this.#running?.abort(new DOMException("已改为新的搜索", "AbortError"));
    const run = this.#running = new AbortController();
    await this.#change((state) => ({ ...state, lastQuery: query }));
    const context = await this.#context(await this.#load());
    const result = (snapshot: SearchSnapshot): JobSearchResult => {
      if (this.#running === run) this.#last = { query, snapshot };
      for (const { job } of snapshot.matches) this.#remember(job);
      return resultView(query, snapshot, context);
    };
    return result(await this.deps.search.run(query, {
      refresh, signal: run.signal, onProgress: (snapshot) => onProgress(result(snapshot)),
    }));
  }

  public async last(): Promise<JobSearchResult | null> {
    return this.#last ? resultView(this.#last.query, this.#last.snapshot, await this.#context(await this.#load())) : null;
  }

  public async detail(jobId: string): Promise<{ job: FoundJobView; text: string }> {
    const job = await this.#complete(await this.#job(jobId));
    return { job: jobView(job, await this.#context(await this.#load())), text: job.text };
  }

  public async save(jobIds: readonly string[]): Promise<SaveFoundJobsResult> {
    const jobs = await Promise.all(jobIds.map((id) => this.#job(id)));
    const result = await saveFoundJobs(jobs, this.deps.library, (job) => this.#complete(job), failureText);
    if (result.saved.length) await this.#announce();
    return result;
  }

  public async dismiss(jobIds: readonly string[], dismissed: boolean): Promise<void> {
    await this.#change((state) => {
      const rest = state.dismissed.filter((id) => !jobIds.includes(id));
      return { ...state, dismissed: dismissed ? [...rest, ...jobIds].slice(-MAX_DISMISSED) : rest };
    });
    await this.#announce();
  }

  public async follow(address: string): Promise<JobSearchState> {
    const board = await this.deps.boards.locate(address);
    const id = `${board.provider}/${board.sourceKey}`;
    const { companies } = await this.#load();
    if (companies.some((company) => company.id === id)) throw new Error("这家公司已经在关注列表里");
    if (companies.length >= MAX_FOLLOWED) throw new Error("最多关注 30 家公司，请先取消一些");
    // Read before it is added: an address that cannot be read is no company to follow.
    const checked = await this.#checked(followed({ id, ...board, company: companyName(board) }, this.#now().toISOString()), true);
    await this.#change((state) => state.companies.some((company) => company.id === id)
      ? state : { ...state, companies: [...state.companies, checked] });
    return this.#announce();
  }

  public async unfollow(companyId: string): Promise<JobSearchState> {
    await this.#change((state) => ({ ...state, companies: state.companies.filter(({ id }) => id !== companyId) }));
    return this.#announce();
  }

  /** Reads the boards one after another; the list shows each as soon as it is known. */
  public async check(companyId?: string): Promise<JobSearchState> {
    const { companies } = await this.#load();
    this.#checking += 1;
    try {
      for (const { id } of companies.filter((company) => !companyId || company.id === companyId)) {
        const company = (await this.#load()).companies.find((current) => current.id === id);
        if (!company || !this.deps.isOpen()) continue;
        const checked = await this.#checked(company);
        // Whatever the user changed in the meantime stays: only this company's reading is replaced.
        await this.#change((state) => ({ ...state, companies: state.companies.map((current) => current.id === id ? checked : current) }));
        await this.#announce();
      }
    } finally { this.#checking -= 1; }
    return this.#announce();
  }

  /** The regular check: only companies that were not read lately, and only while it is switched on. */
  public async checkDue(): Promise<void> {
    const { watch, companies } = await this.#load();
    if (!watch || this.#checking) return;
    for (const { id, checkedAt } of companies) {
      if (!checkedAt || this.#now().getTime() - Date.parse(checkedAt) >= CHECK_EVERY_MS) await this.check(id);
    }
  }

  public async setCompanyFilter(filter: { keyword: string; city: string }): Promise<JobSearchState> {
    await this.#change((state) => ({ ...state, companyFilter: filter }));
    return this.check();
  }

  public async setWatch(watch: boolean): Promise<JobSearchState> {
    await this.#change((state) => ({ ...state, watch }));
    return this.#announce();
  }

  public async seen(companyId: string): Promise<JobSearchState> {
    await this.#change((state) => ({
      ...state, companies: state.companies.map((company) => company.id === companyId ? { ...company, newIds: [] } : company),
    }));
    return this.#announce();
  }

  public async board(address: string): Promise<JobBoardView> {
    const found = await this.deps.boards.locate(address);
    const page = await this.deps.boards.read(found.provider, found.sourceKey, { keyword: "", city: "" });
    return boardView(found, companyName(found, page.company), page);
  }

  async #checked(company: FollowedCompany, mustRead = false): Promise<FollowedCompany> {
    const { companyFilter } = await this.#load();
    try {
      const page = await this.deps.boards.read(company.provider, company.sourceKey, companyFilter);
      return withReading({ ...company, company: companyName(company, page.company) }, page, companyFilter, this.#now());
    } catch (error) {
      if (mustRead) throw new Error(failureText(error), { cause: error });
      return { ...company, problem: failureText(error) };
    }
  }

  async #job(id: string): Promise<FoundJob> {
    const job = this.#jobs.get(id) ?? (await this.#load()).companies.flatMap(({ jobs }) => jobs).find((known) => known.id === id);
    if (!job) throw new Error("这个岗位的内容已经不在了，请重新搜索");
    return job;
  }

  async #complete(job: FoundJob): Promise<FoundJob> {
    if (job.complete) return job;
    const source = jobSearchSource(job.source);
    const company = source ? undefined : (await this.#load()).companies.find(({ id }) => id === job.source);
    const complete = source?.detail ? await source.detail(job, this.deps.fetcher.reader(source.hosts))
      : company ? await this.deps.boards.detail(job, company.provider, company.sourceKey, (await this.#load()).companyFilter) : job;
    this.#remember(complete);
    return complete;
  }

  #remember(job: FoundJob): void {
    // A text that was read in full is not replaced by the summary of a later search.
    if (!job.complete && this.#jobs.get(job.id)?.complete) return;
    this.#jobs.delete(job.id);
    this.#jobs.set(job.id, job);
    if (this.#jobs.size > MAX_REMEMBERED) this.#jobs.delete(this.#jobs.keys().next().value!);
  }

  async #context(state: SavedSearchState): Promise<ViewContext> {
    return { jdIdOf: await savedJobsByUrl(this.deps.library), dismissed: new Set(state.dismissed) };
  }

  #load(): Promise<SavedSearchState> {
    this.#state ??= this.deps.store.read().then(savedSearchState);
    this.#state.catch(() => { this.#state = undefined; });
    return this.#state;
  }

  #change(change: (state: SavedSearchState) => SavedSearchState): Promise<void> {
    const next = this.#writing.then(async () => {
      if (!this.deps.isOpen()) return;
      const state = change(await this.#load());
      await this.deps.store.write(state);
      this.#state = Promise.resolve(state);
    });
    this.#writing = next.catch(() => undefined);
    return next;
  }

  async #announce(): Promise<JobSearchState> {
    const state = await this.state();
    if (this.deps.isOpen()) this.deps.onChanged(state);
    return state;
  }

  #now(): Date { return this.deps.now?.() ?? new Date(); }
}

/** The name a person knows: ours, then what the board states, then the one in its address. */
function companyName({ provider, sourceKey }: BoardAddress, stated: string | null = null): string {
  const known = KNOWN_COMPANIES.find((company) => company.provider === provider && company.sourceKey === sourceKey);
  const key = provider === "teamtailor" ? sourceKey.split(".").find((part) => !["www", "career", "careers", "jobs"].includes(part))!
    : provider === "moka" ? sourceKey.split("/")[1]! : sourceKey.split("/")[0]!;
  return known?.name ?? stated ?? nameFromKey(key);
}
