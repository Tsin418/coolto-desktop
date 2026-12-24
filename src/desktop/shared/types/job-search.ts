import type { JobKind, JobSearchQuery, JobSiteLink, SourceReport } from "../../../job-search/types.js";
import type { BoardProvider } from "../../../job-search/boards/board-address.js";

export type { JobKind, JobSearchQuery, JobSiteLink, BoardProvider };
export type JobSourceReport = SourceReport;

/** A published job as a list shows it. The full text comes with `detail`. */
export interface FoundJobView {
  id: string;
  title: string;
  company: string;
  location: string;
  remote: boolean;
  pay: string | null;
  sourceId: string;
  sourceName: string;
  /** Other sources that list the same job. */
  alsoOn: string[];
  updatedAt: string | null;
  closesAt: string | null;
  url: string;
  notice: string | null;
  /** The posting names a wider place, or none. */
  unsureOfPlace: boolean;
  /** First seen at a followed company since the user last looked. */
  isNew: boolean;
  dismissed: boolean;
  /** The saved job made from it. */
  jdId: string | null;
  /** An application for it is recorded. */
  applied: boolean;
  /** Its text was opened before. */
  viewed: boolean;
  /** Years of work the posting asks for at least; null when it does not say. */
  years: number | null;
  /** How the keyword was met: by the name of the job, by a part of it, or only in the text. */
  match: "title" | "partly" | "text" | null;
}

export interface JobSearchResult {
  query: JobSearchQuery;
  sources: JobSourceReport[];
  jobs: FoundJobView[];
  done: boolean;
  /** Read jobs that would fit but are in another place. */
  elsewhere: number;
}

export interface FollowedCompanyView {
  id: string;
  company: string;
  /** Name of the recruiting system, e.g. "Greenhouse". */
  system: string;
  pageUrl: string;
  checkedAt: string | null;
  problem: string | null;
  open: number | null;
  /** The jobs that answer "only show"; a long list is cut, new ones come first. */
  jobs: FoundJobView[];
  /** How many answer it in all. */
  fitting: number;
  newCount: number;
}

export interface KnownCompanyView { name: string; pageUrl: string; hiresIn: "china" | "hongkong" | "overseas"; followed: boolean }

export interface JobSearchState {
  lastQuery: JobSearchQuery | null;
  companies: FollowedCompanyView[];
  /** Which jobs of followed companies are shown. */
  companyFilter: { keyword: string; city: string };
  knownCompanies: KnownCompanyView[];
  /** The day the companies above were last read by us. */
  knownCompaniesCheckedOn: string;
  /** Checks followed companies when the app opens and every few hours. */
  watch: boolean;
  checking: boolean;
  /** Picked jobs of a batch that was cut off before they were saved. */
  unsaved: FoundJobView[];
}

export interface SaveFoundJobsResult {
  saved: Array<{ id: string; jdId: string }>;
  /** Already among the saved jobs. */
  existing: Array<{ id: string; jdId: string }>;
  failed: Array<{ id: string; title: string; message: string }>;
}

/** The careers page behind an address, for a task that reads it. */
export interface JobBoardView {
  provider: BoardProvider;
  sourceKey: string;
  company: string;
  pageUrl: string;
  open: number | null;
  /** Sites of the company itself where its jobs are applied for; empty when the system does it. */
  applyHosts: string[];
}

export interface JobSearchDesktopApi {
  state(): Promise<JobSearchState>;
  /** Resolves when every source has answered; `onProgress` hears about each one before. */
  search(input: { query: JobSearchQuery; refresh?: boolean }): Promise<JobSearchResult>;
  /** The latest search since the app was opened, as it stands now. No site is asked. */
  last(): Promise<JobSearchResult | null>;
  onProgress(listener: (result: JobSearchResult) => void): () => void;
  sites(query: JobSearchQuery): Promise<JobSiteLink[]>;
  detail(jobId: string): Promise<{ job: FoundJobView; text: string }>;
  save(jobIds: string[]): Promise<SaveFoundJobsResult>;
  /** Remembers on this computer which jobs a batch still has to save; `keep: false` forgets them. */
  keep(input: { jobIds: string[]; keep: boolean }): Promise<void>;
  dismiss(input: { jobIds: string[]; dismissed: boolean }): Promise<void>;
  /** A careers address, of a known system or of the company itself. */
  follow(address: string): Promise<JobSearchState>;
  unfollow(companyId: string): Promise<JobSearchState>;
  /** All followed companies, or one. */
  check(companyId?: string): Promise<JobSearchState>;
  setCompanyFilter(filter: { keyword: string; city: string }): Promise<JobSearchState>;
  setWatch(watch: boolean): Promise<JobSearchState>;
  /** The new jobs of a company were looked at. */
  seen(companyId: string): Promise<JobSearchState>;
  board(address: string): Promise<JobBoardView>;
  onChanged(listener: (state: JobSearchState) => void): () => void;
}
