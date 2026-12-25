import { shallowRef, watch, type Ref } from "vue";

import type { JobRepositoryJd } from "@desktop/types";
import { keptCarried, type ApplyCarried } from "../apply/apply-carry";
import { rankJobs } from "../apply/apply-priority";
import { readDirection } from "../apply/read-direction";
import { searchSaveRun } from "../find-jobs/save-run";
import { readQueue, writeQueue } from "./apply-queue-store";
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

/** The one recorded last, under its name as it is now; nothing when it cannot be read. */
async function named(applicationId: string | undefined): Promise<QueueState["last"]> {
  if (!applicationId) return undefined;
  return desktopApi.applications.get(applicationId)
    .then(({ companyName }) => ({ applicationId, name: companyName }), () => undefined);
}

/**
 * Saved jobs applied for one after another. The panel may be closed for another page or the browser
 * and opened again, and the queue is still there after the page is loaded again. A job in it counts
 * as applied once it has an application, however that was recorded.
 */
export function useApplyQueue(
  reportError: (message: string) => void = () => undefined,
  /** Whether the saved data is open yet; the jobs of a queue left behind cannot be read before. */
  opened?: Ref<boolean>,
) {
  const state = shallowRef<QueueState>();
  const summary = shallowRef<QueueSummary>();
  const moving = shallowRef(false);

  const current = (): string | undefined => state.value?.ids[state.value.index];
  function keep(next: QueueState | undefined): void {
    state.value = next;
    writeQueue(next);
  }

  /** Picks up where the page was left. Jobs deleted or applied for since are passed over. */
  async function revive(left: QueueState): Promise<void> {
    // Jobs that cannot be read now are tried again at the next load.
    const [jobs, last] = await Promise.all([readJobs().catch(() => undefined), named(left.last?.applicationId)]);
    if (!jobs || state.value || summary.value) return;
    const there = (id: string) => jobs.get(id)?.archived === false;
    const ids = left.ids.filter(there);
    let index = left.ids.slice(0, left.index).filter(there).length;
    while (index < ids.length && jobs.get(ids[index]!)!.applications.length) index += 1;
    const { last: _unnamed, ...rest } = left;
    keep(index < ids.length ? { ...rest, ids, index, ...(last ? { last } : {}) } : undefined);
  }
  const left = readQueue();
  if (left && (opened?.value ?? true)) void revive(left);
  else if (left && opened) {
    const stop = watch(opened, (now) => { if (now) { stop(); void revive(left); } });
  }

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
      keep({
        ids: ranked.map(({ id }) => id), index: 0, carried: {},
        reasons: new Map(ranked.map(({ id, reason }) => [id, reason])),
      });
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
      keep({ ...queue, ids, index });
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
    keep(undefined);
  }

  async function finish(): Promise<void> {
    await guarded(async () => sum(await readJobs()));
  }

  function carry(used: ApplyCarried): void {
    if (!state.value) return;
    state.value.carried = keptCarried(state.value.carried, used);
    writeQueue(state.value);
  }
  function remember(last: NonNullable<QueueState["last"]>): void {
    if (state.value) keep({ ...state.value, last });
  }
  function forget(applicationId: string): void {
    if (state.value?.last?.applicationId !== applicationId) return;
    const { last: _gone, ...rest } = state.value;
    keep(rest);
  }
  function dismissSummary(): void { summary.value = undefined; }

  return { advance, carry, current, dismissSummary, finish, forget, moving, remember, start, state, summary };
}

export type ApplyQueue = ReturnType<typeof useApplyQueue>;
