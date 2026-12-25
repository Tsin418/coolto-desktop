import { computed, shallowRef } from "vue";

import { MAX_UNSAVED } from "../../../../job-search/search-state.js";
import type { DesktopApi, FoundJobView } from "../../../shared/types.js";
import { desktopErrorMessage } from "../chat/desktop-error-message.js";
import { translate, translateFormat } from "../i18n/locale.js";
import { inTurns } from "../lib/in-turns.js";
import { createSaveRun, type SaveFailure, type SaveProgress, type SaveReport, type SaveRun } from "./save-run.js";

export type { SaveFailure, SaveProgress };

export interface FoundJobText { id: string; text: string | undefined; error: string | undefined }

/** What can be done with a found job: read it, save it, apply, or put it away. */
export function useFoundJobActions(input: {
  api: DesktopApi;
  patch(ids: readonly string[], change: Partial<FoundJobView>): void;
  saved(jdIds: string[]): void;
  apply(jdId: string): void;
  /** Shows a web address in the built-in browser. */
  openInBrowser(url: string): Promise<unknown>;
  /** Given by the page whose picks and running save outlive it. */
  run?: SaveRun;
}) {
  const { api } = input;
  const selected = shallowRef<FoundJobView>();
  const text = shallowRef<FoundJobText>();
  const run = input.run ?? createSaveRun();
  const { picked, busy, report, progress, failures, batch } = run;
  const notice = computed(() => report.value && { text: report.value.text(), failed: report.value.failed });
  run.page = { change, saved: input.saved };

  async function open(job: FoundJobView | undefined): Promise<void> {
    selected.value = job;
    if (!job) { text.value = undefined; return; }
    if (text.value?.id === job.id && text.value.text) return;
    text.value = { id: job.id, text: undefined, error: undefined };
    try {
      const detail = await api.jobSearch.detail(job.id);
      if (selected.value?.id !== job.id) return;
      text.value = { id: job.id, text: detail.text, error: undefined };
      // The full text can say more than the list did.
      const { location, unsureOfPlace, viewed, years, match } = detail.job;
      const full = { location, unsureOfPlace, viewed, years, match: match ?? job.match };
      const corrected = Object.fromEntries(Object.entries(full).filter(([field, value]) => job[field as keyof FoundJobView] !== value));
      if (Object.keys(corrected).length) change([job.id], corrected);
    } catch (cause) {
      if (selected.value?.id === job.id) text.value = { id: job.id, text: undefined, error: desktopErrorMessage(cause) };
    }
  }

  /** Saves jobs that are not saved yet and returns the saved job of each. One at a time, so it can be stopped. */
  async function save(jobs: readonly FoundJobView[]): Promise<Map<string, string>> {
    const known = new Map(jobs.flatMap((job) => job.jdId ? [[job.id, job.jdId] as const] : []));
    const missing = jobs.filter((job) => !job.jdId);
    if (!missing.length || busy.value) return known;
    batch.value = [];
    busy.value = true; report.value = undefined; failures.value = [];
    const total = { done: 0, failed: 0, total: missing.length, stopping: false };
    // A batch is written down on this computer first: a quit in the middle must not lose the rest.
    const batchIds = missing.length > 1 ? missing.map(({ id }) => id) : [];
    if (batchIds.length) progress.value = total;
    const added: string[] = [];
    let existing = 0;
    const lost: SaveFailure[] = [];
    const step = (change: Partial<SaveProgress>): void => {
      if (progress.value) progress.value = { ...progress.value, ...change };
    };
    // The list on this computer holds so many; the rest join it as room is made.
    let listed = Math.min(batchIds.length, MAX_UNSAVED);
    const keep = async (ids: string[], on: boolean): Promise<void> => {
      if (ids.length) await api.jobSearch.keep({ jobIds: ids, keep: on }).catch(() => undefined);
    };
    try {
      await keep(batchIds.slice(0, listed), true);
      const left = await inTurns(missing, 1, () => Boolean(progress.value?.stopping), async (job) => {
        try {
          const result = await api.jobSearch.save([job.id]);
          for (const { id, jdId } of [...result.saved, ...result.existing]) {
            known.set(id, jdId); run.page!.change([id], { jdId }); pick(id, false);
          }
          added.push(...result.saved.map(({ jdId }) => jdId));
          existing += result.existing.length;
          lost.push(...result.failed.map(({ message }) => ({ job, message })));
        } catch (cause) {
          lost.push({ job, message: desktopErrorMessage(cause) });
        }
        step({ done: added.length + existing, failed: lost.length });
        if (listed < batchIds.length) await keep([batchIds[listed++]!], true);
      });
      // What was not saved stays picked, so one click goes on with it.
      for (const { id } of [...left, ...lost.map(({ job }) => job)]) pick(id, true);
      failures.value = lost;
      report.value = outcome({ saved: added.length, existing, failed: lost, left: left.length });
      if (jobs.length > 1) batch.value = [...known.values()];
      if (added.length) run.page!.saved(added);
      // The run came to its end, finished or stopped by the user: what is left is on the page.
      for (let from = 0; from < batchIds.length; from += MAX_UNSAVED) await keep(batchIds.slice(from, from + MAX_UNSAVED), false);
    } finally { busy.value = false; progress.value = undefined; }
    return known;
  }

  /** The job that is being saved right now is finished; no further one is begun. */
  function stop(): void {
    if (progress.value) progress.value = { ...progress.value, stopping: true };
  }

  /** A retry adds to the batch it belongs to; alone it would take the offer to apply to all of them away. */
  async function retry(): Promise<Map<string, string>> {
    const before = batch.value;
    const known = await save(failures.value.map(({ job }) => job));
    const all = [...new Set([...before, ...known.values()])];
    if (all.length > 1) batch.value = all;
    return known;
  }

  async function apply(job: FoundJobView): Promise<void> {
    const jdId = (await save([job])).get(job.id);
    if (jdId) input.apply(jdId);
  }

  async function dismiss(jobs: readonly FoundJobView[], dismissed: boolean): Promise<void> {
    const ids = jobs.map(({ id }) => id);
    try {
      await api.jobSearch.dismiss({ jobIds: ids, dismissed });
      change(ids, { dismissed });
      picked.value = new Set([...picked.value].filter((id) => !ids.includes(id)));
      if (dismissed && selected.value && ids.includes(selected.value.id)) await open(undefined);
    } catch (cause) { fail(cause); }
  }

  async function openPage(url: string): Promise<void> {
    try { await input.openInBrowser(url); }
    catch (cause) { fail(cause); }
  }

  function fail(cause: unknown): void {
    const message = desktopErrorMessage(cause);
    report.value = { text: () => message, failed: true };
  }

  function pick(id: string, on: boolean): void {
    const next = new Set(picked.value);
    if (on) next.add(id); else next.delete(id);
    picked.value = next;
  }

  function change(ids: readonly string[], value: Partial<FoundJobView>): void {
    input.patch(ids, value);
    if (selected.value && ids.includes(selected.value.id)) selected.value = { ...selected.value, ...value };
  }

  function clear(): void { picked.value = new Set(); report.value = undefined; failures.value = []; batch.value = []; }

  const count = computed(() => picked.value.size);
  return { selected, text, picked, count, busy, notice, progress, failures, batch, stop, retry, open, save, apply, dismiss, openPage, pick, clear };
}

function outcome(result: { saved: number; existing: number; failed: readonly SaveFailure[]; left: number }): SaveReport {
  const { saved, existing, failed, left } = result;
  const text = (): string => [
    saved ? translateFormat("已存 {count} 个岗位", { count: saved }) : "",
    existing ? translateFormat("{count} 个之前存过", { count: existing }) : "",
    failed.length === 1 ? translateFormat("{count} 个没存成：{reason}", { count: 1, reason: translate(failed[0]!.message) }) : "",
    failed.length > 1 ? translateFormat("{count} 个没存成", { count: failed.length }) : "",
    left ? translateFormat("已停下，还有 {count} 个没有存", { count: left }) : "",
  ].filter(Boolean).join(" · ");
  return { text, failed: failed.length > 0 };
}
