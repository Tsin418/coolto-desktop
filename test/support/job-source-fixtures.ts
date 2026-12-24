import { readFileSync } from "node:fs";

import { type JobFetch, PoliteJobFetcher } from "../../src/job-search/job-reader.js";

export function fixture(name: string): string {
  return readFileSync(new URL(`../fixtures/job-sources/${name}`, import.meta.url), "utf8");
}

export interface Asked { url: URL; init: RequestInit }

/** Answers with saved replies of the real sites; the first pattern that fits the address wins. */
export function fakeJobSites(replies: ReadonlyArray<readonly [pattern: string, body: string | number]>) {
  const asked: Asked[] = [];
  const fetch: JobFetch = async (url, init) => {
    asked.push({ url: new URL(url), init });
    const reply = replies.find(([pattern]) => url.includes(pattern))?.[1] ?? 404;
    return typeof reply === "number" ? new Response("", { status: reply }) : new Response(reply);
  };
  return { asked, fetch, fetcher: new PoliteJobFetcher(fetch, { spacingMs: 0 }) };
}
