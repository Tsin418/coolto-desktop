import { computed, ref, watch } from "vue";

import type { BrowserJobsShellApi, BrowserPageJobsView, BrowserTabState } from "@desktop/types";
import { fieldNames, type BrowserFilledField } from "./filled-fields";
import { ipcErrorText } from "../app/ipc-error-text";
import { translate, translateFormat } from "../i18n/locale";
import { inTurns } from "../lib/in-turns";

/** The panel below the toolbar that keeps the jobs of the open page. */
export function usePageJobs(shell: BrowserJobsShellApi, tab: () => BrowserTabState | undefined) {
  const open = ref(false);
  const busy = ref<"reading" | "saving">();
  const view = ref<BrowserPageJobsView>();
  const form = ref({ title: "", company: "", location: "" });
  const ticked = ref<string[]>([]);
  const message = ref<{ text: string; failed: boolean }>();
  const savedJob = ref<string>();
  /** What the last click added to the saved job; empty when nothing is to be taken back. */
  const added = ref<BrowserFilledField[]>([]);
  const listing = ref(false);
  /** Kept when the panel closes: saving goes on, and the panel shows it again. */
  const progress = ref<{ done: number; failed: number; total: number; stopping: boolean }>();
  const failures = ref<Array<{ url: string; title: string; message: string }>>([]);
  let attempt = 0;
  let listRead = "";
  /** What came of a list and was not seen, or still wants an answer. */
  let news: { text: string; failed: boolean } | undefined;

  const waiting = computed(() => (view.value?.jobs ?? []).filter(({ saved }) => !saved));
  const chosen = computed(() => waiting.value.filter(({ url }) => ticked.value.includes(url)));

  // What was read belongs to one page; on the next one it would be saved under a wrong name.
  watch([() => tab()?.id, () => tab()?.url], close);

  function close(): void {
    attempt += 1;
    open.value = false;
    busy.value = view.value = message.value = savedJob.value = undefined;
  }

  async function toggle(): Promise<void> {
    if (open.value) { close(); return; }
    open.value = true;
    await read();
  }

  async function read(): Promise<void> {
    const mine = ++attempt;
    busy.value = "reading";
    view.value = message.value = savedJob.value = undefined;
    ticked.value = [];
    added.value = [];
    await run(mine, "读取页面失败，请刷新后重试。", async () => {
      const next = await shell.readPageJobs();
      if (mine !== attempt) return;
      view.value = next;
      form.value = { title: next.job?.title ?? "", company: next.job?.company ?? "", location: next.job?.location ?? "" };
      savedJob.value = next.job?.saved && !next.job.saved.completes ? next.job.saved.jdId : undefined;
      listing.value = !next.job;
    });
    if (mine === attempt && news) {
      message.value = news;
      if (!failures.value.length) news = undefined;
    }
    // One click keeps a job that was read whole; anything unsure waits for the user to check it.
    if (mine === attempt && sure(view.value)) void save();
  }

  function sure(read: BrowserPageJobsView | undefined): boolean {
    const job = read?.job;
    return Boolean(job && !job.saved && !job.notice && job.title && job.company && !job.companyFrom && !read!.jobs.length);
  }

  /** Adds only what the saved job lacks; the panel then says what, and offers to take it back. */
  async function fill(step: "missing" | "undo"): Promise<void> {
    const current = view.value;
    if (!current?.job?.saved || busy.value) return;
    busy.value = "saving";
    const mine = attempt;
    await run(mine, "岗位操作失败", async () => {
      const result = await shell.savePageJob({ readId: current.readId, ...form.value, fill: step });
      if (mine !== attempt) return;
      added.value = result.filled ?? [];
      say(step === "undo" ? translate("已撤销") : translateFormat("已补上{fields}", { fields: fieldNames(added.value) }));
    });
  }

  async function save(): Promise<void> {
    const current = view.value;
    if (!current?.job || busy.value || !form.value.title.trim()) return;
    busy.value = "saving";
    const mine = attempt;
    await run(mine, "岗位操作失败", async () => {
      const { jdId, title, state } = await shell.savePageJob({ readId: current.readId, ...form.value });
      if (mine !== attempt) return;
      savedJob.value = jdId;
      say(translateFormat(state === "saved" ? "已保存“{title}”" : state === "updated" ? "已补全“{title}”的岗位描述" : "“{title}”之前已经存过", { title }));
    });
  }

  /** Two at a time, as the host reads them, so that it shows how far it is and can be stopped. */
  async function saveChosen(): Promise<void> {
    if (view.value && chosen.value.length) await saveList(view.value.readId, chosen.value.map(({ url, title }) => ({ url, title })));
  }

  async function saveList(readId: string, jobs: ReadonlyArray<{ url: string; title: string }>, again = false): Promise<void> {
    if (busy.value || progress.value || !jobs.length) return;
    const mine = attempt;
    busy.value = "saving";
    message.value = news = undefined;
    failures.value = [];
    listRead = readId;
    progress.value = { done: 0, failed: 0, total: jobs.length, stopping: false };
    const states: string[] = [];
    const lost: typeof failures.value = [];
    let first = true;
    let broken = "";
    let dropped = 0;
    const left = await inTurns(jobs, 2, () => Boolean(progress.value?.stopping || broken), async ({ url, title }) => {
      // A retry goes on with the list of the first click, which may no longer be the open one.
      const how = again ? { fresh: false, again: first } : { fresh: first };
      first = false;
      try {
        const { items, reason } = await shell.savePageJobs({ readId, urls: [url], ...how });
        const state = items[0]?.state ?? "failed";
        // Stopped while it was being read: it did not fail, it was left out.
        if (state === "failed" && progress.value?.stopping && reason === "已取消读取") { dropped += 1; return; }
        states.push(state);
        if (state === "failed") lost.push({ url, title, message: ipcErrorText(new Error(reason ?? ""), translate("读取失败，请稍后再试，或直接粘贴正文")) });
        else if (view.value) {
          view.value = { ...view.value, jobs: view.value.jobs.map((job) => job.url === url ? { ...job, saved: true } : job) };
        }
      } catch (cause) {
        // The host no longer has the list, so no further job of it can be saved.
        broken = ipcErrorText(cause, translate("岗位操作失败"));
      }
      if (progress.value) progress.value = { ...progress.value, done: states.length - lost.length, failed: lost.length };
    });
    progress.value = undefined;
    failures.value = lost;
    if (mine === attempt) busy.value = undefined;
    const count = (...wanted: string[]) => states.filter((state) => wanted.includes(state)).length;
    say([
      ...(count("saved", "card") ? [translateFormat("已保存 {count} 个。", { count: count("saved", "card") })] : []),
      ...(count("known") ? [translateFormat("{count} 个之前存过。", { count: count("known") })] : []),
      ...(count("card") ? [translateFormat("其中 {count} 个只存了列表上的内容，打开岗位页再点一次「收下岗位」可以补全描述。", { count: count("card") })] : []),
      ...(lost.length ? [translateFormat("{count} 个没有存上：{reason}", { count: lost.length, reason: lost[0]!.message })] : []),
      ...(broken ? [broken] : []),
      ...(left.length + dropped && !broken ? [translateFormat("已停下，还有 {count} 个没有存。", { count: left.length + dropped })] : []),
    ].join(" "), lost.length > 0 || Boolean(broken));
    // Whoever closed the panel, or has something to retry, is told again on the next opening.
    if (lost.length || !open.value) news = message.value;
  }

  function stop(): void {
    if (!progress.value) return;
    progress.value = { ...progress.value, stopping: true };
    // A page being opened in the background would otherwise be waited for.
    void shell.stopPageReads?.();
  }

  /** Saves what failed again, also after the panel was closed or on another page. */
  async function retry(): Promise<void> {
    const failed = failures.value;
    ticked.value = failed.map(({ url }) => url);
    await saveList(listRead, failed, true);
  }

  function forget(): void {
    failures.value = [];
    message.value = news = undefined;
  }

  async function run(mine: number, fallback: string, action: () => Promise<void>): Promise<void> {
    message.value = undefined;
    try { await action(); } catch (cause) {
      if (mine === attempt) say(ipcErrorText(cause, translate(fallback)), true);
    } finally {
      if (mine === attempt) busy.value = undefined;
    }
  }

  function say(text: string, failed = false): void { message.value = { text, failed }; }

  function toggleAll(): void {
    ticked.value = chosen.value.length === waiting.value.length ? [] : waiting.value.map(({ url }) => url);
  }

  return {
    open, busy, view, form, ticked, message, savedJob, listing, waiting, chosen, progress, failures,
    toggle, close, save, saveChosen, fill, added, stop, retry, forget, toggleAll,
  };
}
