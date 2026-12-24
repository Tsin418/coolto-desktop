import { computed, ref, watch } from "vue";

import type { BrowserJobsShellApi, BrowserPageJobsView, BrowserTabState } from "@desktop/types";
import { ipcErrorText } from "../app/ipc-error-text";
import { translate, translateFormat } from "../i18n/locale";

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
  let attempt = 0;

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

  async function saveChosen(): Promise<void> {
    const current = view.value;
    if (!current || busy.value || !chosen.value.length) return;
    busy.value = "saving";
    const mine = attempt;
    await run(mine, "岗位操作失败", async () => {
      const { items, reason } = await shell.savePageJobs({ readId: current.readId, urls: chosen.value.map(({ url }) => url) });
      if (mine !== attempt) return;
      const count = (...states: string[]) => items.filter(({ state }) => states.includes(state)).length;
      const kept = new Set(items.filter(({ state }) => state !== "failed").map(({ url }) => url));
      view.value = { ...current, jobs: current.jobs.map((job) => kept.has(job.url) ? { ...job, saved: true } : job) };
      say([
        ...(count("saved", "card") ? [translateFormat("已保存 {count} 个。", { count: count("saved", "card") })] : []),
        ...(count("known") ? [translateFormat("{count} 个之前存过。", { count: count("known") })] : []),
        ...(count("card") ? [translateFormat("其中 {count} 个只存了列表上的内容，打开岗位页再点一次「收下岗位」可以补全描述。", { count: count("card") })] : []),
        ...(count("failed") ? [translateFormat("{count} 个没有存上：{reason}", { count: count("failed"), reason: ipcErrorText(new Error(reason ?? ""), "读取失败，请稍后再试，或直接粘贴正文") })] : []),
      ].join(" "), count("failed") > 0);
    });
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

  return { open, busy, view, form, ticked, message, savedJob, listing, waiting, chosen, toggle, close, save, saveChosen, toggleAll };
}
