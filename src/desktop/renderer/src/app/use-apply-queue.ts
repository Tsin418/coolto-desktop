import { shallowRef } from "vue";

import type { JobRepositoryJd } from "@desktop/types";
import { keptCarried, type ApplyCarried } from "../apply/apply-carry";
import { rankJobs } from "../apply/apply-priority";
import { readDirection } from "../apply/read-direction";
import { searchSaveRun } from "../find-jobs/save-run";
import { ipcErrorText } from "./ipc-error-text";
import { desktopApi } from "../lib/desktop-api";

export interface QueueState {
  ids: readonly string[];
  index: number;
  reasons: ReadonlyMap<string, string>;
  carried: ApplyCarried;
  /** The application recorded last, which the next job's panel still names. */
  last?: { applicationId: string; name: string };
}

export interface QueueSummary {
  applied: number;
  skipped: number;
  /** Not reached when the user ended early. */
  left: number;
}

async function readJobs(): Promise<Map<string, JobRepositoryJd>> {
  const { jds } = await desktopApi.jobAssets.get();
  return new Map(jds.map((jd) => [jd.id, jd]));
}

/**
 * Saved jobs applied for one after another. It lives as long as the window: the panel may be
 * closed for another page or the browser and opened again. A job in it counts as applied once
 * it has an application, however that was recorded.
 */
export function useApplyQueue(reportError: (message: string) => void = () => undefined) {
  const state = shallowRef<QueueState>();
  const summary = shallowRef<QueueSummary>();
  const moving = shallowRef(false);

  const current = (): string | undefined => state.value?.ids[state.value.index];

  async function guarded<T>(work: () => Promise<T>): Promise<T | undefined> {
    if (moving.value) return undefined;
    moving.value = true;
    try { return await work(); }
    catch (cause) { reportError(ipcErrorText(cause, "没能读取岗位，请重试")); return undefined; }
    finally { moving.value = false; }
  }

  /** Answers the first job, or nothing when none of them is left to apply for. */
  async function start(jdIds: readonly string[]): Promise<string | undefined> {
    return guarded(async () => {
      const [jobs, direction] = await Promise.all([readJobs(), readDirection()]);
      const open = [...new Set(jdIds)].flatMap((id) => {
        const job = jobs.get(id);
        return job && !job.archived && !job.applications.length ? [job] : [];
      });
      if (!open.length) { reportError("这些岗位都已经记录过投递了"); return undefined; }
      const ranked = rankJobs(open, direction);
      summary.value = undefined;
      state.value = {
        ids: ranked.map(({ id }) => id), index: 0, carried: {},
        reasons: new Map(ranked.map(({ id, reason }) => [id, reason])),
      };
      return current();
    });
  }

  /** The next job that is still there and not applied for; after the last one the sum. */
  async function advance(): Promise<string | undefined> {
    const next = await guarded(async () => {
      const jobs = await readJobs();
      const queue = state.value;
      if (!queue) return undefined;
      // Jobs deleted or archived meanwhile are neither applied for nor skipped.
      const ids = queue.ids.filter((id, at) => at <= queue.index || jobs.get(id)?.archived === false);
      let index = queue.index + 1;
      while (index < ids.length && jobs.get(ids[index]!)!.applications.length) index += 1;
      state.value = { ...queue, ids, index };
      if (index >= ids.length) sum(jobs);
      return { id: ids[index] };
    });
    // Unread jobs leave the panel on the one it shows.
    return next ? next.id : current();
  }

  function sum(jobs: ReadonlyMap<string, JobRepositoryJd>): void {
    const queue = state.value;
    if (!queue) return;
    const applied = (id: string) => Boolean(jobs.get(id)?.applications.length);
    const done = queue.ids.filter(applied).length;
    const skipped = queue.ids.filter((id, at) => at < queue.index && !applied(id)).length;
    summary.value = { applied: done, skipped, left: queue.ids.length - done - skipped };
    // The search page offered this batch; once its queue is over the offer is too.
    if (searchSaveRun.batch.value.some((id) => queue.ids.includes(id))) searchSaveRun.batch.value = [];
    state.value = undefined;
  }

  async function finish(): Promise<void> {
    await guarded(async () => sum(await readJobs()));
  }

  function carry(used: ApplyCarried): void {
    if (state.value) state.value.carried = keptCarried(state.value.carried, used);
  }
  function remember(last: NonNullable<QueueState["last"]>): void {
    if (state.value) state.value = { ...state.value, last };
  }
  function forget(applicationId: string): void {
    if (state.value?.last?.applicationId !== applicationId) return;
    const { last: _gone, ...rest } = state.value;
    state.value = rest;
  }
  function dismissSummary(): void { summary.value = undefined; }

  return { advance, carry, current, dismissSummary, finish, forget, moving, remember, start, state, summary };
}

export type ApplyQueue = ReturnType<typeof useApplyQueue>;
