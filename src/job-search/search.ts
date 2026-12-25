/** One search over all sources at once. Each answers in its own time, and one that fails stops nobody. */
import { aliasOf } from "./alias.js";
import { JobSourceError, type PoliteJobFetcher } from "./job-reader.js";
import { SITE_CHANGED } from "./job-text.js";
import { matchJobs, type MatchedJob } from "./match.js";
import { sourcesFor } from "./sources/index.js";
import type { FoundJobs, JobSearchQuery, JobSearchSource, SourceReport } from "./types.js";

export interface SearchSnapshot {
  sources: SourceReport[];
  matches: MatchedJob[];
  done: boolean;
  /** Read jobs that would fit but are in another place. */
  elsewhere: number;
}

export interface SearchOptions {
  /** Ask again although the last answer is still fresh. */
  refresh?: boolean;
  signal?: AbortSignal;
  /** The careers pages of followed companies, asked beside the public sources. */
  companies?: readonly JobSearchSource[];
  onProgress?(snapshot: SearchSnapshot): void;
}

const FRESH_MS = 10 * 60_000;
/** Even a repeated "search again" leaves a site alone for this long. */
const REST_MS = 60_000;
const MAX_CACHED = 60;
/** A source with fewer fitting jobs than this is asked again in other words, a few sources at most. */
const FEW = 3;
const MAX_ALIASES = 3;

interface Answer { at: number; found: Promise<FoundJobs> }

export class JobSearch {
  readonly #answers = new Map<string, Answer>();

  public constructor(
    private readonly fetcher: PoliteJobFetcher,
    private readonly now: () => number = Date.now,
    private readonly sources: (kind: JobSearchQuery["kind"]) => JobSearchSource[] = sourcesFor,
  ) {}

  public async run(query: JobSearchQuery, options: SearchOptions = {}): Promise<SearchSnapshot> {
    options.signal?.throwIfAborted();
    const sources = [...this.sources(query.kind), ...options.companies ?? []];
    const own = new Set(options.companies?.map(({ id }) => id));
    const found = new Map<string, FoundJobs>();
    const reports = sources.map((source): SourceReport => {
      const reason = source.skip?.(query) ?? null;
      return {
        id: source.id, name: source.name, home: source.home, moreUrl: source.moreUrl?.(query) ?? null,
        state: reason ? "skipped" : "waiting", kept: 0, read: 0, total: null, message: reason, readAt: null,
        ...(source.followed ? { followed: source.followed } : {}),
      };
    });
    const snapshot = (): SearchSnapshot => {
      // First, so that of two equal listings the one on the company's own page stays.
      const read = [...found].sort(([left], [right]) => Number(own.has(right)) - Number(own.has(left))).flatMap(([, { jobs }]) => jobs);
      const matches = matchJobs(read, query, this.now());
      const elsewhere = query.city.trim() ? Math.max(matchJobs(read, { ...query, city: "" }, this.now()).length - matches.length, 0) : 0;
      for (const report of reports) {
        report.kept = matches.filter(({ job, alsoOn }) => job.source === report.id || alsoOn.includes(report.name)).length;
      }
      return { sources: reports.map((report) => ({ ...report })), matches, elsewhere, done: reports.every(({ state }) => state !== "waiting") };
    };
    options.onProgress?.(snapshot());
    const tell = () => { if (!options.signal?.aborted) options.onProgress?.(snapshot()); };
    let spare = MAX_ALIASES;
    await Promise.all(sources.map(async (source, index) => {
      const report = reports[index]!;
      if (report.state === "skipped") return;
      try {
        const answer = source.followed ? { at: this.now(), found: source.search(query, this.fetcher.reader(source.hosts)) }
          : this.#ask(source, query, options.refresh ?? false);
        let result = await answer.found;
        found.set(source.id, result);
        const alias = source.words && aliasOf(query.keyword, source.words);
        if (alias && spare > 0 && !options.signal?.aborted && matchJobs(result.jobs, query, this.now()).length < FEW) {
          spare -= 1;
          tell();
          // The first answer stands when this one cannot be had.
          const more = await this.#ask(source, { ...query, keyword: alias }, options.refresh ?? false, true).found.catch(() => undefined);
          if (more) found.set(source.id, result = both(result, more));
        }
        Object.assign(report, { state: "done", read: result.jobs.length, total: result.total, readAt: new Date(answer.at).toISOString() });
      } catch (error) {
        Object.assign(report, { state: "failed", message: sourceFailure(error) });
      }
      tell();
    }));
    options.signal?.throwIfAborted();
    return snapshot();
  }

  /** Searches for the same words share one request. */
  #ask(source: JobSearchSource, query: JobSearchQuery, refresh: boolean, once = false): Answer {
    const key = JSON.stringify([source.id, query.keyword.trim().toLowerCase(), query.city.trim().toLowerCase(), query.kind, once]);
    const known = this.#answers.get(key);
    if (known && this.now() - known.at < (refresh ? REST_MS : FRESH_MS)) return known;
    const answer: Answer = { at: this.now(), found: source.search(query, this.fetcher.reader(source.hosts), { once }) };
    this.#answers.delete(key);
    this.#answers.set(key, answer);
    if (this.#answers.size > MAX_CACHED) this.#answers.delete(this.#answers.keys().next().value!);
    // A failure is not an answer worth keeping.
    answer.found.catch(() => { if (this.#answers.get(key) === answer) this.#answers.delete(key); });
    return answer;
  }
}

function both(first: FoundJobs, more: FoundJobs): FoundJobs {
  const ids = new Set(first.jobs.map(({ id }) => id));
  const jobs = [...first.jobs, ...more.jobs.filter(({ id }) => !ids.has(id))];
  return { jobs, total: first.total === null ? null : Math.max(first.total, jobs.length) };
}

/** The address of a source is ours, so a missing page is not something the user could correct. */
function sourceFailure(error: unknown): string {
  return error instanceof JobSourceError && (error.status === 404 || error.status === 410) ? SITE_CHANGED : failureText(error);
}

/** Only our own words reach the user; whatever else went wrong is not something they can act on. */
export function failureText(error: unknown): string {
  if (error instanceof JobSourceError) return error.message;
  return error instanceof Error && /\p{Script=Han}/u.test(error.message) ? error.message : "暂时读不了，请稍后再试";
}
