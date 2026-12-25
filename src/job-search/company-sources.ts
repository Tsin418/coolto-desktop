/** The careers pages of followed companies as further sources of one search. */
import type { CompanyBoards } from "./board-reader.js";
import { JOB_BOARDS, type BoardPage } from "./boards/index.js";
import type { FollowedCompany } from "./followed-companies.js";
import { JobSourceError } from "./job-reader.js";
import { keywordScore, namesRole, ONLY_IN_TEXT } from "./keywords.js";
import { COMPANY_SITE, type JobSearchQuery, type JobSearchSource } from "./types.js";

/** A board that could not be read is left alone for this long, and for less after "search again". */
const FAILED_FOR_MS = 10 * 60_000;
const REST_MS = 60_000;
/** Below what the fetcher allows at once, so the public sources are never all kept waiting. */
const AT_ONCE = 2;

export interface CompanySearch {
  refresh: boolean;
  signal: AbortSignal;
  /** A board was read; `at` is when its site was asked. */
  onRead(companyId: string, page: BoardPage, at: number): void;
  onFailed(companyId: string, error: unknown): void;
}

export class CompanySources {
  readonly #failed = new Map<string, { at: number; error: unknown }>();
  readonly #waiting: Array<() => void> = [];
  #active = 0;

  public constructor(private readonly boards: CompanyBoards, private readonly now: () => number = Date.now) {}

  public sources(companies: readonly FollowedCompany[], search: CompanySearch): JobSearchSource[] {
    return companies.map((company) => {
      const board = JOB_BOARDS[company.provider];
      return {
        id: company.id, name: company.company, home: board.pageUrl(company.sourceKey), hosts: [],
        kinds: ["social", "campus", "remote"], followed: true,
        search: async (query) => {
          const page = await this.#page(company, query, search);
          // As the followed list does: a role is not met by a text that merely mentions it.
          const byTitle = namesRole(query.keyword);
          const jobs = page.jobs.filter((job) => {
            const score = keywordScore(query.keyword, job.title, job.text);
            return score > (byTitle ? ONLY_IN_TEXT : 0);
          }).map((job) => ({ ...job, sourceName: COMPANY_SITE, company: job.company || company.company }));
          return { jobs, total: page.total };
        },
      };
    });
  }

  async #page({ id, provider, sourceKey }: FollowedCompany, { keyword, city }: JobSearchQuery, search: CompanySearch): Promise<BoardPage> {
    const asked = { keyword, city };
    const kept = this.boards.kept(provider, sourceKey, asked);
    if (kept) return this.#told(id, kept.page, kept.at, search);
    const failed = this.#failed.get(id);
    if (failed && this.now() - failed.at < (search.refresh ? REST_MS : FAILED_FOR_MS)) throw failed.error;
    while (this.#active >= AT_ONCE) await new Promise<void>((resolve) => this.#waiting.push(resolve));
    this.#active += 1;
    try {
      // A newer search has taken over: nothing is asked for this one any more.
      search.signal.throwIfAborted();
      const reading = this.boards.reading(provider, sourceKey, asked);
      const page = await this.#told(id, reading.page, reading.at, search).catch((error: unknown) => {
        // Only an answer of the site is held against it; a lost connection is tried again, as for public sources.
        if (!(error instanceof JobSourceError) || error.status !== undefined) this.#failed.set(id, { at: this.now(), error });
        search.onFailed(id, error);
        throw error;
      });
      this.#failed.delete(id);
      return page;
    } finally {
      this.#active -= 1;
      this.#waiting.shift()?.();
    }
  }

  async #told(id: string, reading: Promise<BoardPage>, at: number, search: CompanySearch): Promise<BoardPage> {
    const page = await reading;
    search.onRead(id, page, at);
    return page;
  }
}
