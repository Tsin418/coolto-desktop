import assert from "node:assert/strict";
import test from "node:test";

import type { DesktopApi, JobSearchState } from "../src/desktop/shared/types.js";
import {
  companiesWithNews, openCompanyNews, readCompanyNews, searchPlace,
} from "../src/desktop/renderer/src/find-jobs/company-news.js";
import { deferred, settle } from "./support/renderer-mount.js";

const state = (...counts: number[]) => ({ companies: counts.map((newCount, at) => ({ id: `c${at}`, newCount })) }) as unknown as JobSearchState;

test("the count follows the state, and a late first answer does not undo a newer one", async () => {
  const first = deferred<JobSearchState>();
  let change!: (next: JobSearchState) => void;
  let stopped = false;
  const api = { jobSearch: { state: () => first.promise, onChanged: (listener: typeof change) => {
    change = listener;
    return () => { stopped = true; };
  } } } as unknown as DesktopApi;
  const shown: number[] = [];
  const stop = readCompanyNews(api, (count) => shown.push(count));
  change(state(0));
  first.resolve(state(2, 1));
  await settle();
  assert.deepEqual(shown, [0]);
  change(state(2, 0, 3));
  assert.deepEqual(shown, [0, 5]);
  stop();
  assert.ok(stopped);
});

test("the way from the today page leads to the followed companies that have news", () => {
  openCompanyNews();
  assert.deepEqual([searchPlace.view, searchPlace.fromNews], ["companies", true]);
  assert.deepEqual(companiesWithNews(state(2, 0, 1)), ["c0", "c2"]);
});
