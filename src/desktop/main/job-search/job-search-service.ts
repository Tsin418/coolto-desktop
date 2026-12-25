/** The job search of one user: asks public sources, keeps followed companies, saves what is picked. */
import { savedApplications, type ApplicationPages } from "../../../inbox-signals/saved-applications.js";
import type { CompanyBoards } from "../../../job-search/board-reader.js";
import { placeMatch } from "../../../job-search/cities.js";
import { CompanySources } from "../../../job-search/company-sources.js";
import { keywordScore } from "../../../job-search/keywords.js";
import type { PoliteJobFetcher } from "../../../job-search/job-reader.js";
import { failureText, type JobSearch, type SearchSnapshot } from "../../../job-search/search.js";
import { MAX_DISMISSED, MAX_UNSAVED, type SavedSearchState, type SearchStateStore } from "../../../job-search/search-state.js";
import { jobSearchSource } from "../../../job-search/sources/index.js";
import type { FoundJob, JobSearchQuery } from "../../../job-search/types.js";
import type { FoundJobView, JobBoardView, JobSearchResult, JobSearchState, SaveFoundJobsResult } from "../../shared/types.js";
import { companyName, FollowedCompanyChecks } from "./followed-company-checks.js";
import { FoundJobMemory } from "./found-job-memory.js";
import { boardView, jobView, resultView, stateView, type ViewContext } from "./job-search-views.js";
import { savedMarks, saveFoundJobs, type JobLibrary } from "./saved-jobs.js";
import { SearchStateHolder } from "./search-state-holder.js";

export interface JobSearchDeps {
  search: JobSearch;
  boards: CompanyBoards;
  fetcher: PoliteJobFetcher;
  store: SearchStateStore;
  library: JobLibrary;
  /** Recorded applications, so that a job is not applied to twice by mistake. */
  applications?: ApplicationPages<{ jdId: string | null; pendingConfirmation: boolean }>;
  /** False once this user's data was cleared or closed: nothing may be written any more. */
  isOpen(): boolean;
  onChanged(state: JobSearchState): void;
  now?(): Date;
}

export class JobSearchService {
  readonly #jobs: FoundJobMemory;
  readonly #companySources: CompanySources;
  readonly #state: SearchStateHolder;
  readonly #companies: FollowedCompanyChecks;
  /** Found jobs that turned out to be a saved one with another address. */
  readonly #sameAsSaved = new Map<string, string>();
  #saving: Promise<unknown> = Promise.resolve();
  #running: AbortController | undefined;
  /** What is saved and put away right now; a search that is still running shows it too. */
  #context: ViewContext = { jdIdOf: () => null, appliedTo: () => false, dismissed: new Set(), viewed: new Set() };
  /** The latest search, for a page that is opened again. */
  #last: { query: JobSearchQuery; snapshot: SearchSnapshot } | undefined;

  public constructor(private readonly deps: JobSearchDeps) {
    this.#state = new SearchStateHolder(deps.store, () => deps.isOpen());
    this.#companies = new FollowedCompanyChecks({
      state: this.#state, boards: deps.boards, isOpen: () => deps.isOpen(),
      changed: () => this.#announce(), now: () => deps.now?.() ?? new Date(),
    });
    this.#companySources = new CompanySources(deps.boards, () => deps.now?.().getTime() ?? Date.now());
    this.#jobs = new FoundJobMemory({ state: this.#state, boards: deps.boards, fetcher: deps.fetcher });
  }

  public async state(): Promise<JobSearchState> {
    const state = await this.#state.load();
    const context = await this.#look(state);
    // One saved another way, such as from the built-in browser, is off the list for good.
    await this.#forget((state.unsaved ?? []).filter((job) => context.jdIdOf(job)).map(({ id }) => id)).catch(() => undefined);
    // Not waited for: the list is shown at once and hears of each company as it is read.
    void this.#companies.checkNeverRead(state.companies)?.then(() => this.#announce()).catch(() => undefined);
    return stateView(await this.#state.load(), context, this.#companies.checking);
  }

  /** A job was saved somewhere else; a list that waits to be finished may name it. */
  public async librarySaved(): Promise<void> {
    if ((await this.#state.load()).unsaved?.length) await this.#announce();
  }

  public async search(
    query: JobSearchQuery, refresh: boolean, onProgress: (result: JobSearchResult) => void,
  ): Promise<JobSearchResult> {
    this.#running?.abort(new DOMException("已改为新的搜索", "AbortError"));
    const run = this.#running = new AbortController();
    // Remembering the words is a convenience; without it the search still works.
    await this.#state.change((state) => ({ ...state, lastQuery: query })).catch(() => undefined);
    const saved = await this.#state.load();
    await this.#look(saved);
    const reads: Array<Promise<unknown>> = [];
    const companies = this.#companySources.sources(saved.companies, {
      refresh, signal: run.signal,
      onRead: (id, page, at) => { reads.push(this.#companies.record(id, page, query, at).catch(() => false)); },
      onFailed: (id, error) => { reads.push(this.#companies.failed(id, error).then(() => true, () => false)); },
    });
    const result = (snapshot: SearchSnapshot): JobSearchResult => {
      if (this.#running === run) this.#last = { query, snapshot };
      for (const { job } of snapshot.matches) this.#jobs.remember(job);
      return resultView(query, snapshot, this.#context);
    };
    const found = await this.deps.search.run(query, {
      refresh, signal: run.signal, companies, onProgress: (snapshot) => onProgress(result(snapshot)),
    });
    if ((await Promise.all(reads)).some(Boolean)) await this.#announce();
    return result(found);
  }

  public async last(): Promise<JobSearchResult | null> {
    return this.#last ? resultView(this.#last.query, this.#last.snapshot, await this.#look(await this.#state.load())) : null;
  }

  public async detail(jobId: string): Promise<{ job: FoundJobView; text: string }> {
    const job = await this.#jobs.complete(await this.#jobs.find(jobId));
    const state = await this.#state.load();
    const query = this.#last?.query;
    // A followed company's job can be opened from the search or from its own list.
    const searched = Boolean(jobSearchSource(job.source) || this.#last?.snapshot.matches.some((match) => match.job.id === job.id));
    const city = !searched ? state.companyFilter.city : query && query.kind !== "remote" ? query.city : "";
    const unsureOfPlace = placeMatch(job.location, city) === "wide";
    // Remembered for the next time; the text is shown even when it cannot be written down.
    if (!state.viewed.includes(job.id)) {
      await this.#state.change((now) => ({ ...now, viewed: [...now.viewed, job.id].slice(-MAX_DISMISSED) })).catch(() => undefined);
    }
    const score = query && searched ? keywordScore(query.keyword, job.title, job.text) : undefined;
    const context = await this.#look(await this.#state.load());
    return { job: jobView(job, context, { unsureOfPlace, ...(score === undefined ? {} : { score }) }), text: job.text };
  }

  /** One after the other: a job that is being saved is known to the next request. */
  public save(jobIds: readonly string[]): Promise<SaveFoundJobsResult> {
    const next = this.#saving.then(async () => {
      const jobs = await Promise.all(jobIds.map((id) => this.#jobs.find(id)));
      const result = await saveFoundJobs(jobs, this.deps.library, (job) => this.#jobs.complete(job), failureText);
      for (const { id, jdId } of result.existing) this.#sameAsSaved.set(id, jdId);
      const done = [...result.saved, ...result.existing].map(({ id }) => id);
      // Only bookkeeping: the jobs are saved whether or not this can be written down.
      await this.#forget(done).catch(() => undefined);
      await this.#announce();
      return result;
    });
    this.#saving = next.catch(() => undefined);
    return next;
  }

  /** Writes down which jobs a batch still has to save, so that quitting does not lose them; `false` forgets them. */
  public async keep(jobIds: readonly string[], keep: boolean): Promise<void> {
    if (keep) {
      const jobs = await Promise.all(jobIds.map((id) => this.#jobs.find(id)));
      await this.#state.change((state) => ({
        ...state, unsaved: [...(state.unsaved ?? []).filter(({ id }) => !jobIds.includes(id)), ...jobs].slice(-MAX_UNSAVED),
      }));
    } else await this.#forget(jobIds);
    await this.#announce();
  }

  async #forget(jobIds: readonly string[]): Promise<void> {
    const gone = new Set(jobIds);
    if (!(await this.#state.load()).unsaved?.some(({ id }) => gone.has(id))) return;
    await this.#state.change((state) => ({ ...state, unsaved: (state.unsaved ?? []).filter(({ id }) => !gone.has(id)) }));
  }

  public async dismiss(jobIds: readonly string[], dismissed: boolean): Promise<void> {
    await this.#state.change((state) => {
      const rest = state.dismissed.filter((id) => !jobIds.includes(id));
      return { ...state, dismissed: dismissed ? [...rest, ...jobIds].slice(-MAX_DISMISSED) : rest };
    });
    await this.#announce();
  }

  public async follow(address: string): Promise<JobSearchState> {
    await this.#companies.follow(address);
    return this.#announce();
  }

  public async unfollow(companyId: string): Promise<JobSearchState> {
    await this.#companies.unfollow(companyId);
    return this.#announce();
  }

  public async check(companyId?: string): Promise<JobSearchState> {
    await this.#companies.check(companyId);
    return this.#announce();
  }

  public async checkDue(): Promise<void> {
    if (await this.#companies.checkDue()) await this.#announce();
  }

  public async setCompanyFilter(filter: { keyword: string; city: string }): Promise<JobSearchState> {
    await this.#companies.setFilter(filter);
    return this.#announce();
  }

  public async setWatch(watch: boolean): Promise<JobSearchState> {
    await this.#state.change((state) => ({ ...state, watch }));
    return this.#announce();
  }

  public async seen(companyId: string): Promise<JobSearchState> {
    await this.#companies.seen(companyId);
    return this.#announce();
  }

  public async board(address: string): Promise<JobBoardView> {
    const found = await this.deps.boards.locate(address);
    const page = await this.deps.boards.read(found.provider, found.sourceKey, { keyword: "", city: "" });
    return boardView(found, companyName(found, page.company), page);
  }

  async #look(state: SavedSearchState): Promise<ViewContext> {
    const source = this.deps.applications;
    const applications = source ? await savedApplications(source).catch(() => []) : [];
    // One that may or may not have been sent is not called applied.
    const applied = new Set(applications.flatMap(({ jdId, pendingConfirmation }) => jdId && !pendingConfirmation ? [jdId] : []));
    this.#context = {
      ...await savedMarks(this.deps.library, applied, this.#sameAsSaved),
      dismissed: new Set(state.dismissed), viewed: new Set(state.viewed),
    };
    return this.#context;
  }

  async #announce(): Promise<JobSearchState> {
    const state = await this.state();
    if (this.deps.isOpen()) this.deps.onChanged(state);
    return state;
  }
}
