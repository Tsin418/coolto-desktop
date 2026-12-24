/** What the job search remembers on this computer between two starts. */
import { isBoardProvider, isSourceKey } from "./boards/board-address.js";
import { MAX_FOLLOWED, type CompanyFilter, type FollowedCompany } from "./followed-companies.js";
import { type FoundJob, JOB_KINDS, type JobSearchQuery } from "./types.js";

export interface SavedSearchState {
  version: 1;
  lastQuery: JobSearchQuery | null;
  companyFilter: CompanyFilter;
  /** False once the user switches off the regular check. */
  watch: boolean;
  companies: FollowedCompany[];
  dismissed: string[];
  /** Jobs whose text the user has opened. */
  viewed: string[];
  /** Picked jobs of a batch that is not saved yet, kept whole: after a quit no search knows them. */
  unsaved?: FoundJob[];
}

/** Everything the file keeps apart from the companies: what a backup carries of it. */
export type SearchSettings = Pick<SavedSearchState, "lastQuery" | "companyFilter" | "watch" | "dismissed" | "viewed">;

export function hasSearchSettings({ lastQuery, companyFilter, watch, dismissed, viewed }: SearchSettings): boolean {
  return Boolean(lastQuery || companyFilter.keyword || companyFilter.city || !watch || dismissed.length || viewed.length);
}

/** A backup's settings beside those chosen here: what is set here stays, and a check switched off stays off. */
export function withSearchSettings(here: SavedSearchState, kept: SearchSettings): SavedSearchState {
  const chosen = here.companyFilter.keyword || here.companyFilter.city;
  return {
    ...here,
    lastQuery: here.lastQuery ?? kept.lastQuery,
    companyFilter: chosen ? here.companyFilter : kept.companyFilter,
    watch: here.watch && kept.watch,
    dismissed: marks(kept.dismissed, here.dismissed),
    viewed: marks(kept.viewed, here.viewed),
  };
}

/** Marks on found jobs from both; over the limit the ones made on this computer are the ones that stay. */
function marks(kept: readonly string[], here: readonly string[]): string[] {
  const mine = new Set(here);
  return [...kept.filter((id) => !mine.has(id)), ...here].slice(-MAX_DISMISSED);
}

export interface SearchStateStore {
  read(): Promise<unknown>;
  write(state: SavedSearchState): Promise<void>;
}

export const MAX_DISMISSED = 2_000;
export const MAX_UNSAVED = 500;

export function emptySearchState(): SavedSearchState {
  return { version: 1, lastQuery: null, companyFilter: { keyword: "", city: "" }, watch: true, companies: [], dismissed: [], viewed: [] };
}

/** A file of another version, or a damaged one, loses only what cannot be read. */
export function savedSearchState(value: unknown): SavedSearchState {
  const state = value as Partial<SavedSearchState> | null;
  if (!state || typeof state !== "object" || state.version !== 1) return emptySearchState();
  const { lastQuery: query, companyFilter: filter } = state;
  return {
    version: 1,
    lastQuery: query && isText(query.keyword) && isText(query.city) && JOB_KINDS.includes(query.kind) ? query : null,
    companyFilter: filter && isText(filter.keyword) && isText(filter.city) ? filter : { keyword: "", city: "" },
    watch: state.watch !== false,
    companies: (Array.isArray(state.companies) ? state.companies : []).filter(isCompany).slice(0, MAX_FOLLOWED),
    dismissed: texts(state.dismissed).slice(-MAX_DISMISSED),
    viewed: texts(state.viewed).slice(-MAX_DISMISSED),
    unsaved: (Array.isArray(state.unsaved) ? state.unsaved : []).filter(isJob).slice(0, MAX_UNSAVED),
  };
}

function isJob(value: unknown): value is FoundJob {
  const job = value as Partial<FoundJob> | null;
  return Boolean(job && typeof job === "object" && [job.id, job.source, job.sourceName, job.title, job.company, job.location, job.url, job.text].every(isText));
}

function isCompany(value: unknown): value is FollowedCompany {
  const company = value as Partial<FollowedCompany> | null;
  return Boolean(company && typeof company === "object" && isBoardProvider(company.provider) && isText(company.sourceKey) &&
    isSourceKey(company.provider, company.sourceKey) && isText(company.id) && isText(company.company) &&
    [company.jobs, company.newIds, company.knownIds].every(Array.isArray));
}

function isText(value: unknown): value is string { return typeof value === "string"; }
function texts(value: unknown): string[] { return Array.isArray(value) ? value.filter(isText) : []; }
