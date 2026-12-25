/** Reads pasted job links one by one, says which could not be read, and saves the ticked ones. */
import { computed, onBeforeUnmount, reactive, ref, toRaw, watch } from "vue";

import { sameJobUrl } from "../../../../jd/duplicates";
import { MAX_PASTED_LINKS } from "../../../../jd/page/link-list";
import type { JobPage } from "../../../../jd/page/job-page-types";
import { saveJobLinks } from "../../../../jd/page/save-job-links";
import { ipcErrorText } from "../app/ipc-error-text";
import { translate, translateFormat } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";
import { useJobPageOpening } from "./use-job-page-opening";

export interface LinkRow {
  url: string;
  state: "waiting" | "reading" | "read" | "unread" | "known" | "saved";
  page?: JobPage;
  reason?: string;
}

/** A person opens a page or two at a time; so does the app. */
const AT_ONCE = 2;

export function useJdLinks(links: () => readonly string[], onSaved: () => void) {
  const found = new Map<string, LinkRow>();
  const rows = ref<LinkRow[]>([]);
  const unticked = ref(new Set<string>());
  const reading = ref(false);
  const saving = ref(false);
  const result = ref<string>();
  const pages = useJobPageOpening();
  let cancelled = false;
  let closed = false;
  /** Links were pasted while others were being read. */
  let more = false;
  onBeforeUnmount(() => {
    closed = true;
    if (reading.value) pages.stop();
  });

  watch(() => links().join("\n"), () => {
    // What was read stays read while the user edits the list.
    rows.value = links().slice(0, MAX_PASTED_LINKS).map((url) => {
      const row = found.get(url) ?? reactive<LinkRow>({ url, state: "waiting" });
      found.set(url, row);
      return row;
    });
    result.value = undefined;
  }, { immediate: true });

  const waiting = computed(() => rows.value.filter((row) => row.state === "waiting" || row.state === "unread"));
  const readable = computed(() => rows.value.filter((row) => row.state === "read"));
  const chosen = computed(() => readable.value.filter((row) => !unticked.value.has(row.url)));

  /** `fresh`: only the links not tried yet, as after another paste. */
  async function read(fresh = false): Promise<void> {
    if (reading.value) { more ||= fresh; return; }
    reading.value = true;
    cancelled = more = false;
    result.value = undefined;
    const queue = waiting.value.filter((row) => !fresh || row.state === "waiting");
    // Only a help: without the library a saved job is still found when it is saved.
    const saved = await desktopApi.jobAssets.get().then(({ jds }) => jds, () => []);
    const next = async (): Promise<void> => {
      for (let row = queue.shift(); row && !closed && !cancelled; row = queue.shift()) await readOne(row, saved);
    };
    await Promise.all(Array.from({ length: AT_ONCE }, next));
    reading.value = false;
    if (more && !closed && !cancelled) await read(true);
  }

  async function readOne(row: LinkRow, saved: ReadonlyArray<{ sourceUrl: string | null }>): Promise<void> {
    row.state = "reading";
    delete row.reason;
    try {
      const page = await desktopApi.jobAssets.readJobPage(row.url);
      row.page = page;
      if (page.jobs) row.reason = translate("这是岗位列表页，单独粘贴它来选岗位");
      else if (!page.title.trim() || !page.rawText.trim()) row.reason = translate(page.notice ?? "没认出岗位名称，单独粘贴它来补上");
      const known = saved.some((jd) => sameJobUrl(jd.sourceUrl, page.sourceUrl || row.url));
      row.state = row.reason ? "unread" : known ? "known" : "read";
    } catch (cause) {
      // Cancelled is not a failure: the link waits for the next go.
      row.state = cancelled ? "waiting" : "unread";
      if (!cancelled) row.reason = ipcErrorText(cause, "读取失败，请稍后再试，或直接粘贴正文");
    } finally {
      pages.done(row.url);
    }
  }

  function cancel(): void {
    cancelled = true;
    pages.stop();
  }

  function toggle(url: string): void {
    const next = new Set(unticked.value);
    if (!next.delete(url)) next.add(url);
    unticked.value = next;
  }

  async function save(): Promise<void> {
    if (saving.value || !chosen.value.length) return;
    saving.value = true;
    const picked = chosen.value;
    const { prepareJdCreate, executeJdProposal } = desktopApi.jobAssets;
    const results = await saveJobLinks(picked.map((row) => ({ url: row.url, title: row.page!.title })), {
      // The page as it was read: what the list wraps around it cannot be sent to the app.
      read: async (url) => toRaw(found.get(url)!.page!),
      prepare: prepareJdCreate, execute: executeJdProposal, stopped: () => closed,
      onResult: ({ url, state, reason }) => {
        const row = found.get(url)!;
        if (state === "failed") row.reason = ipcErrorText(reason, "没有存上");
        else row.state = state;
      },
    });
    saving.value = false;
    const count = (state: "saved" | "known" | "failed") => results.filter((item) => item.state === state).length;
    result.value = [
      translateFormat("已保存 {count} 个", { count: count("saved") }),
      ...count("known") ? [translateFormat("{count} 个之前存过", { count: count("known") })] : [],
      ...count("failed") ? [translateFormat("{count} 个没存成", { count: count("failed") })] : [],
    ].join(" · ");
    if (count("saved")) onSaved();
  }

  return { rows, chosen, waiting, unticked, reading, saving, result, opening: pages.opening, read, cancel, toggle, save };
}
