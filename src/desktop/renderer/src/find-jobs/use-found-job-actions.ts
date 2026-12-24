import { computed, shallowRef } from "vue";

import type { DesktopApi, FoundJobView } from "../../../shared/types.js";
import { desktopErrorMessage } from "../chat/desktop-error-message.js";
import { translate, translateFormat } from "../i18n/locale.js";

export interface FoundJobText { id: string; text: string | undefined; error: string | undefined }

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

  /** Saves jobs that are not saved yet and returns the saved job of each. */
  async function save(jobs: readonly FoundJobView[]): Promise<Map<string, string>> {
    const known = new Map(jobs.flatMap((job) => job.jdId ? [[job.id, job.jdId] as const] : []));
    const missing = jobs.filter((job) => !job.jdId);
    if (!missing.length || busy.value) return known;
    busy.value = true; notice.value = undefined;
    try {
      const result = await api.jobSearch.save(missing.map(({ id }) => id));
      for (const { id, jdId } of [...result.saved, ...result.existing]) { known.set(id, jdId); change([id], { jdId }); }
      picked.value = new Set(result.failed.map(({ id }) => id));
      notice.value = outcome(result);
      if (result.saved.length) input.saved(result.saved.map(({ jdId }) => jdId));
    } catch (cause) {
      notice.value = { text: desktopErrorMessage(cause), failed: true };
    } finally { busy.value = false; }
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

  function clear(): void { picked.value = new Set(); notice.value = undefined; }

  const count = computed(() => picked.value.size);
  return { selected, text, picked, count, busy, notice, open, save, apply, dismiss, openPage, pick, clear };
}

function outcome(result: Awaited<ReturnType<DesktopApi["jobSearch"]["save"]>>): { text: string; failed: boolean } {
  const parts = [
    result.saved.length ? translateFormat("已存 {count} 个岗位", { count: result.saved.length }) : "",
    result.existing.length ? translateFormat("{count} 个之前存过", { count: result.existing.length }) : "",
    result.failed.length ? translateFormat("{count} 个没存成：{reason}", { count: result.failed.length, reason: translate(result.failed[0]!.message) }) : "",
  ];
  return { text: parts.filter(Boolean).join(" · "), failed: result.failed.length > 0 };
}
