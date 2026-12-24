import { computed, ref, watch } from "vue";

import type { BrowserJobsShellApi, BrowserPageJobsView, BrowserTabState } from "@desktop/types";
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
  const listing = ref(false);
  /** Kept when the panel closes: saving goes on, and the panel shows it again. */
  const progress = ref<{ done: number; failed: number; total: number; stopping: boolean }>();
  const failures = ref<Array<{ url: string; title: string; message: string }>>([]);
  let attempt = 0;

  const waiting = computed(() => (view.value?.jobs ?? []).filter(({ saved }) => !saved));
  const chosen = computed(() => waiting.value.filter(({ url }) => ticked.value.includes(url)));

  // What was read belongs to one page; on the next one it would be saved under a wrong name.
  watch([() => tab()?.id, () => tab()?.url], close);

  function close(): void {
    attempt += 1;
    open.value = false;
    busy.value = view.value = message.value = savedJob.value = undefined;
    failures.value = [];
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
    failures.value = [];
    await run(mine, "读取页面失败，请刷新后重试。", async () => {
      const next = await shell.readPageJobs();
      if (mine !== attempt) return;
      view.value = next;
      form.value = { title: next.job?.title ?? "", company: next.job?.company ?? "", location: next.job?.location ?? "" };
      savedJob.value = next.job?.saved && !next.job.saved.completes ? next.job.saved.jdId : undefined;
      listing.value = !next.job;
    });
    // One click keeps a job that was read whole; anything unsure waits for the user to check it.
    if (mine === attempt && sure(view.value)) void save();
  }

  function sure(read: BrowserPageJobsView | undefined): boolean {
    const job = read?.job;
    return Boolean(job && !job.saved && !job.notice && job.title && job.company && !read!.jobs.length);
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
    const current = view.value;
    if (!current || busy.value || progress.value || !chosen.value.length) return;
    const jobs = [...chosen.value];
    const mine = attempt;
    busy.value = "saving";
    message.value = undefined;
    failures.value = [];
    progress.value = { done: 0, failed: 0, total: jobs.length, stopping: false };
    const states: string[] = [];
    const lost: typeof failures.value = [];
    let first = true;
    let broken = "";
    const left = await inTurns(jobs, 2, () => Boolean(progress.value?.stopping || broken), async ({ url, title }) => {
      const fresh = first;
      first = false;
      try {
        const { items, reason } = await shell.savePageJobs({ readId: current.readId, urls: [url], fresh });
        const state = items[0]?.state ?? "failed";
        states.push(state);
        if (state === "failed") lost.push({ url, title, message: ipcErrorText(new Error(reason ?? ""), translate("读取失败，请稍后再试，或直接粘贴正文")) });
        else if (mine === attempt && view.value) {
          view.value = { ...view.value, jobs: view.value.jobs.map((job) => job.url === url ? { ...job, saved: true } : job) };
        }
      } catch (cause) {
        // The host no longer has the list, so no further job of it can be saved.
        broken = ipcErrorText(cause, translate("岗位操作失败"));
      }
      if (progress.value) progress.value = { ...progress.value, done: states.length - lost.length, failed: lost.length };
    });
    progress.value = undefined;
    if (mine === attempt) {
      busy.value = undefined;
      failures.value = lost;
    }
    const count = (...wanted: string[]) => states.filter((state) => wanted.includes(state)).length;
    say([
      ...(count("saved", "card") ? [translateFormat("已保存 {count} 个。", { count: count("saved", "card") })] : []),
      ...(count("known") ? [translateFormat("{count} 个之前存过。", { count: count("known") })] : []),
      ...(count("card") ? [translateFormat("其中 {count} 个只存了列表上的内容，打开岗位页再点一次「收下岗位」可以补全描述。", { count: count("card") })] : []),
      ...(lost.length ? [translateFormat("{count} 个没有存上：{reason}", { count: lost.length, reason: lost[0]!.message })] : []),
      ...(broken ? [broken] : []),
      ...(left.length && !broken ? [translateFormat("已停下，还有 {count} 个没有存。", { count: left.length })] : []),
    ].join(" "), lost.length > 0 || Boolean(broken));
  }

  function stop(): void {
    if (progress.value) progress.value = { ...progress.value, stopping: true };
  }

  /** Ticks exactly what failed and saves it again. */
  async function retry(): Promise<void> {
    ticked.value = failures.value.map(({ url }) => url);
    await saveChosen();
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
    toggle, close, save, saveChosen, stop, retry, toggleAll,
  };
}
