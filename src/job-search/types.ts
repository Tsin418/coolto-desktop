/** Jobs that are published for everyone to read. No model and no sign-in is needed for any of this. */
export const JOB_KINDS = ["social", "campus", "remote"] as const;
/** Experienced hires, graduates and interns, or work from anywhere. */
export type JobKind = typeof JOB_KINDS[number];

/** Where a job of a followed company is said to be listed, and the filter that names all of them. */
export const COMPANY_SITE = "公司官网";
export const FOLLOWED_SOURCES = "followed";

export interface JobSearchQuery {
  keyword: string;
  /** As the user typed it, in Chinese or English; empty means anywhere. */
  city: string;
  kind: JobKind;
}

/** One published job. Its texts come from other sites: shown as plain text, never followed. */
export interface FoundJob {
  /** "<where it was read>:<its id there>" */
  id: string;
  /** Id of the search source, or "<provider>/<key>" of a company's own job page. */
  source: string;
  sourceName: string;
  title: string;
  company: string;
  location: string;
  remote: boolean;
  /** In the words of the source; null when it says nothing. */
  pay: string | null;
  updatedAt: string | null;
  closesAt: string | null;
  /** Always https. */
  url: string;
  text: string;
  /** False while the source keeps the full text on the page of the job. */
  complete: boolean;
  /** Something the user has to know before applying. */
  notice: string | null;
}

export interface FoundJobs {
  jobs: FoundJob[];
  /** How many the source says it has, which can be more than it handed out. */
  total: number | null;
}

/** Reads public addresses only; the host adds timeouts, spacing and size limits. */
export interface JobReader {
  json(url: string, options?: { body?: unknown }): Promise<unknown>;
  text(url: string): Promise<string>;
}

export interface JobSearchSource {
  id: string;
  name: string;
  /** Front page of the site, for "all results are there". */
  home: string;
  /** The only hosts this source may ask. */
  hosts: readonly string[];
  kinds: readonly JobKind[];
  /** Why this source has nothing to say about the query; undefined when it can be asked. */
  skip?(query: JobSearchQuery): string | undefined;
  /** The language of the keyword it is asked with; left out when it is not asked with one. */
  words?: "zh" | "en";
  /** A followed company's own careers page; it keeps its answers itself. */
  followed?: true;
  /** `once`: a second wording of the same search, which may cost one request only. */
  search(query: JobSearchQuery, read: JobReader, options?: { once?: boolean }): Promise<FoundJobs>;
  /** The full text of a job whose search result is only a summary. */
  detail?(job: FoundJob, read: JobReader): Promise<FoundJob>;
  /** Where a person sees all results of the same search. */
  moreUrl?(query: JobSearchQuery): string;
}

/** How one source took part in a search. */
export interface SourceReport {
  id: string;
  name: string;
  home: string;
  /** A followed company's own careers page. */
  followed?: true;
  moreUrl: string | null;
  state: "waiting" | "done" | "failed" | "skipped";
  /** Jobs of this source that answer the query. */
  kept: number;
  /** How many of its results were read; often fewer than it has. */
  read: number;
  /** As many as the site says it has for the keyword; null when it does not say. */
  total: number | null;
  /** Why it failed or was not asked. */
  message: string | null;
  readAt: string | null;
}

/** The search page of a job site, for the built-in browser. */
export interface JobSiteLink {
  id: string;
  name: string;
  url: string;
  /** False when the site has to be told the city on its page. */
  cityFilled: boolean;
}
