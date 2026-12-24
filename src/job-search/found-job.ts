import { httpsUrl, isoDate, lines, string } from "./job-text.js";
import type { FoundJob, FoundJobs } from "./types.js";

export interface JobFields {
  externalId: unknown;
  title: unknown;
  company: unknown;
  location: unknown;
  url: unknown;
  text: string;
  remote?: boolean;
  pay?: string | null;
  updatedAt?: unknown;
  closesAt?: unknown;
  complete?: boolean;
  notice?: string | null;
}

const MAX_NAME = 280;

/** A row without a name, an id or a safe address is left out; one odd row must not hide the rest. */
export function foundJob(source: string, sourceName: string, fields: JobFields): FoundJob | undefined {
  const [externalId, title, url] = [string(fields.externalId), oneLine(fields.title), httpsUrl(fields.url)];
  if (!externalId || externalId.length > 400 || !title || !url) return undefined;
  const location = oneLine(fields.location);
  return {
    id: `${source}:${externalId}`, source, sourceName, title, company: oneLine(fields.company), location,
    remote: fields.remote ?? /\bremote\b|远程/iu.test(`${title} ${location}`),
    pay: fields.pay ? oneLine(fields.pay) : null,
    updatedAt: isoDate(fields.updatedAt), closesAt: isoDate(fields.closesAt),
    url, text: fields.text, complete: fields.complete ?? true, notice: fields.notice ?? null,
  };
}

export function foundJobs(jobs: ReadonlyArray<FoundJob | undefined>, total: unknown): FoundJobs {
  const kept = jobs.filter((job): job is FoundJob => job !== undefined);
  return { jobs: kept, total: typeof total === "number" && Number.isFinite(total) ? Math.max(total, kept.length) : null };
}

function oneLine(value: unknown): string {
  return lines(value).replace(/\s+/gu, " ").trim().slice(0, MAX_NAME);
}
