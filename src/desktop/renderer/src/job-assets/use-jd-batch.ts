import { computed, onBeforeUnmount, ref, watch } from "vue";

import type { JobPageLink } from "@desktop/types";
import { sameJobUrl } from "../../../../jd/duplicates";
import { saveJobLinks, type JobLinkState } from "../../../../jd/page/save-job-links";
import { ipcErrorText } from "../app/ipc-error-text";
import { appLocale, translateFormat } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";
import { useJobPageOpening } from "./use-job-page-opening";

/** The jobs of a page that lists many: ticked, then saved together. */
export function useJdBatch(links: () => readonly JobPageLink[], onSaved: () => void) {
  const ticked = ref(new Set<string>());
  const states = ref(new Map<string, JobLinkState | "known_before">());
  const saving = ref(false);
  const result = ref<string>();
  const pages = useJobPageOpening();
  let cancelled = false;
  let closed = false;
  onBeforeUnmount(() => {
    closed = true;
    if (saving.value) pages.stop();
  });

  watch(links, async (now) => {
    ticked.value = new Set();
    states.value = new Map();
    result.value = undefined;
    // Only a help while choosing: without the library every job can still be ticked.
    const saved = await desktopApi.jobAssets.get().then(({ jds }) => jds, () => []);
    if (links() !== now) return;
    const known = now.filter(({ url }) => saved.some((jd) => sameJobUrl(jd.sourceUrl, url)));
    states.value = new Map([...known.map(({ url }) => [url, "known_before"] as const), ...states.value]);
  }, { immediate: true });

  const done = (url: string): boolean => ["saved", "known", "known_before"].includes(states.value.get(url) ?? "");
  const open = computed(() => links().filter(({ url }) => !done(url)));
  const chosen = computed(() => open.value.filter(({ url }) => ticked.value.has(url)));
  const all = computed(() => open.value.length > 0 && chosen.value.length === open.value.length);

  function toggle(url: string): void {
    const next = new Set(ticked.value);
    if (!next.delete(url)) next.add(url);
    ticked.value = next;
  }
  function toggleAll(): void {
    ticked.value = new Set(all.value ? [] : open.value.map(({ url }) => url));
  }

  async function save(): Promise<void> {
    if (saving.value || !chosen.value.length) return;
    saving.value = true;
    result.value = undefined;
    cancelled = false;
    const { readJobPage, prepareJdCreate, executeJdProposal } = desktopApi.jobAssets;
    const results = await saveJobLinks(chosen.value, {
      read: (url) => readJobPage(url).finally(() => pages.done(url)), prepare: prepareJdCreate, execute: executeJdProposal,
      stopped: () => closed || cancelled,
      // What was cancelled is not saved, and did not fail either.
      onResult: ({ url, state }) => { if (!(cancelled && state === "failed")) states.value = new Map(states.value).set(url, state); },
    });
    saving.value = false;
    result.value = summaryOf(cancelled ? results.filter(({ state }) => state !== "failed") : results);
    if (results.some(({ state }) => state === "saved")) onSaved();
  }

  function cancel(): void {
    cancelled = true;
    pages.stop();
  }

  return { ticked, states, saving, result, opening: pages.opening, open, chosen, all, done, toggle, toggleAll, save, cancel };
}

function summaryOf(results: ReadonlyArray<{ state: JobLinkState; reason?: unknown }>): string {
  const count = (state: JobLinkState) => results.filter((item) => item.state === state).length;
  const failed = results.find(({ state }) => state === "failed");
  return [
    ...(count("saved") ? [translateFormat("已保存 {count} 个", { count: count("saved") })] : []),
    ...(count("known") ? [translateFormat("{count} 个之前存过", { count: count("known") })] : []),
    ...(failed ? [translateFormat("{count} 个没有存上：{reason}", { count: count("failed"), reason: ipcErrorText(failed.reason, "读取失败，请稍后再试，或直接粘贴正文") })] : []),
  ].join(appLocale.value === "zh-CN" ? "，" : ", ");
}
