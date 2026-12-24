/** What the job search remembers on this computer between two starts. */
import { isBoardProvider, isSourceKey } from "./boards/board-address.js";
import { MAX_FOLLOWED, type CompanyFilter, type FollowedCompany } from "./followed-companies.js";
import { JOB_KINDS, type JobSearchQuery } from "./types.js";

export interface SavedSearchState {
  version: 1;
  lastQuery: JobSearchQuery | null;
  companyFilter: CompanyFilter;
  /** False once the user switches off the regular check. */
  watch: boolean;
  companies: FollowedCompany[];
  dismissed: string[];
}

export interface SearchStateStore {
  read(): Promise<unknown>;
  write(state: SavedSearchState): Promise<void>;
}

export const MAX_DISMISSED = 2_000;

export function emptySearchState(): SavedSearchState {
  return { version: 1, lastQuery: null, companyFilter: { keyword: "", city: "" }, watch: true, companies: [], dismissed: [] };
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
  };
}

function isCompany(value: unknown): value is FollowedCompany {
  const company = value as Partial<FollowedCompany> | null;
  return Boolean(company && typeof company === "object" && isBoardProvider(company.provider) && isText(company.sourceKey) &&
    isSourceKey(company.provider, company.sourceKey) && isText(company.id) && isText(company.company) &&
    [company.jobs, company.newIds, company.knownIds].every(Array.isArray));
}

function isText(value: unknown): value is string { return typeof value === "string"; }
function texts(value: unknown): string[] { return Array.isArray(value) ? value.filter(isText) : []; }
