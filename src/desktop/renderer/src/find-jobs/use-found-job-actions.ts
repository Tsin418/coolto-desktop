import { computed, shallowRef } from "vue";

import type { DesktopApi, FoundJobView } from "../../../shared/types.js";
import { desktopErrorMessage } from "../chat/desktop-error-message.js";
import { translate, translateFormat } from "../i18n/locale.js";
import { inTurns } from "../lib/in-turns.js";

export interface FoundJobText { id: string; text: string | undefined; error: string | undefined }
export interface SaveProgress { done: number; failed: number; total: number; stopping: boolean }
export interface SaveFailure { job: FoundJobView; message: string }

/** What can be done with a found job: read it, save it, apply, or put it away. */
export function useFoundJobActions(input: {
  api: DesktopApi;
  patch(ids: readonly string[], change: Partial<FoundJobView>): void;
  saved(jdIds: string[]): void;
  apply(jdId: string): void;
  /** Shows a web address in the built-in browser. */
  openInBrowser(url: string): Promise<unknown>;
}) {
  const { api } = input;
  const selected = shallowRef<FoundJobView>();
  const text = shallowRef<FoundJobText>();
  const picked = shallowRef<ReadonlySet<string>>(new Set());
  const busy = shallowRef(false);
  const notice = shallowRef<{ text: string; failed: boolean }>();
  const progress = shallowRef<SaveProgress>();
  const failures = shallowRef<readonly SaveFailure[]>([]);
  /** The saved jobs of the last batch, offered to be applied to one after another. */
  const batch = shallowRef<readonly string[]>([]);

  async function open(job: FoundJobView | undefined): Promise<void> {
    selected.value = job;
    if (!job) { text.value = undefined; return; }
    if (text.value?.id === job.id && text.value.text) return;
    text.value = { id: job.id, text: undefined, error: undefined };
    try {
      const detail = await api.jobSearch.detail(job.id);
      if (selected.value?.id !== job.id) return;
      text.value = { id: job.id, text: detail.text, error: undefined };
      const { location, unsureOfPlace } = detail.job;
      if (location !== job.location || unsureOfPlace !== job.unsureOfPlace) change([job.id], { location, unsureOfPlace });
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
    busy.value = true; notice.value = undefined; failures.value = [];
    const total = { done: 0, failed: 0, total: missing.length, stopping: false };
    if (missing.length > 1) progress.value = total;
    const added: string[] = [];
    let existing = 0;
    const lost: SaveFailure[] = [];
    const step = (change: Partial<SaveProgress>): void => {
      if (progress.value) progress.value = { ...progress.value, ...change };
    };
    try {
      const left = await inTurns(missing, 1, () => Boolean(progress.value?.stopping), async (job) => {
        try {
          const result = await api.jobSearch.save([job.id]);
          for (const { id, jdId } of [...result.saved, ...result.existing]) {
            known.set(id, jdId); change([id], { jdId }); pick(id, false);
          }
          added.push(...result.saved.map(({ jdId }) => jdId));
          existing += result.existing.length;
          lost.push(...result.failed.map(({ message }) => ({ job, message })));
        } catch (cause) {
          lost.push({ job, message: desktopErrorMessage(cause) });
        }
        step({ done: added.length + existing, failed: lost.length });
      });
      // What was not saved stays picked, so one click goes on with it.
      for (const { id } of [...left, ...lost.map(({ job }) => job)]) pick(id, true);
      failures.value = lost;
      notice.value = outcome({ saved: added.length, existing, failed: lost, left: left.length });
      if (jobs.length > 1) batch.value = [...known.values()];
      if (added.length) input.saved(added);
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
    } catch (cause) { notice.value = { text: desktopErrorMessage(cause), failed: true }; }
  }

  async function openPage(url: string): Promise<void> {
    try { await input.openInBrowser(url); }
    catch (cause) { notice.value = { text: desktopErrorMessage(cause), failed: true }; }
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

  function clear(): void { picked.value = new Set(); notice.value = undefined; failures.value = []; batch.value = []; }

  const count = computed(() => picked.value.size);
  return { selected, text, picked, count, busy, notice, progress, failures, batch, stop, retry, open, save, apply, dismiss, openPage, pick, clear };
}

function outcome(result: { saved: number; existing: number; failed: readonly SaveFailure[]; left: number }): { text: string; failed: boolean } {
  const { saved, existing, failed, left } = result;
  const parts = [
    saved ? translateFormat("已存 {count} 个岗位", { count: saved }) : "",
    existing ? translateFormat("{count} 个之前存过", { count: existing }) : "",
    failed.length === 1 ? translateFormat("{count} 个没存成：{reason}", { count: 1, reason: translate(failed[0]!.message) }) : "",
    failed.length > 1 ? translateFormat("{count} 个没存成", { count: failed.length }) : "",
    left ? translateFormat("已停下，还有 {count} 个没有存", { count: left }) : "",
  ];
  return { text: parts.filter(Boolean).join(" · "), failed: failed.length > 0 };
}
